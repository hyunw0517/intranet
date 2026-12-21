import { Injectable, NotFoundException } from "@nestjs/common";
import { BoardType, Prisma, Users } from "src/generated/prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { PaginatePage } from "src/common/util/pagination.util";
import { BoardAuthService } from "./board-auth.service";
import { PostSearchPageQueryDto } from "./dto/post-search-query.dto";
import { SEARCH_PREVIEW_COUNT, SEARCH_SNIPPET_LENGTH } from "./const/post.const";

type SearchUser = Pick<Users, 'id' | 'role' | 'adminPermissions'>;

// 검색할 수 있는 게시판 (캘린더는 일정이라 제외, 카테고리는 글이 없음)
const SEARCHABLE_TYPES: BoardType[] = [ BoardType.NORMAL, BoardType.NOTICE, BoardType.ALBUM ];

type SearchBoard = {
    id: number;
    name: string;
    type: BoardType;
    isAnonymous: boolean;
    categoryName: string | null;
};

const searchItemSelect = {
    id: true,
    title: true,
    contentText: true,
    isSecret: true,
    createdAt: true,
    authorDepartmentName: true,
    authorPositionName: true,
    author: { select: { id: true, name: true, nickname: true } },
} satisfies Prisma.PostSelect;

type SearchRow = Prisma.PostGetPayload<{ select: typeof searchItemSelect }>;

//* 통합검색 (게시판 글)
// 요약(게시판별 최신 5개)과 [더보기](게시판 하나의 페이지)가 같은 대상 게시판·검색 조건을 쓴다.
@Injectable()
export class PostSearchService {

    constructor(
        private readonly prisma: PrismaService,
        private readonly boardAuthService: BoardAuthService,
    ){}

    //* 게시판별 묶음: 결과가 있는 게시판만, 사이드바 순서
    async search( user: SearchUser, q: string ){
        const boards = await this.searchableBoards( user );
        if( boards.length === 0 ){
            return { groups: [] };
        }

        const where = this.searchWhere( user, q, boards );
        const counts = await this.prisma.post.groupBy({
            by: [ 'boardId' ],
            where,
            _count: { _all: true },
        });
        const totals = new Map( counts.map( ( c ) => [ c.boardId, c._count._all ] ) );

        // 게시판마다 최신 5개 (게시판 수가 많지 않아 게시판별 쿼리로 충분하다)
        const groups = await Promise.all(
            boards
                .filter( ( board ) => totals.has( board.id ) )
                .map( async ( board ) => {
                    const rows = await this.prisma.post.findMany({
                        select: searchItemSelect,
                        where: { ...where, boardId: board.id },
                        orderBy: [ { createdAt: 'desc' }, { id: 'desc' } ],
                        take: SEARCH_PREVIEW_COUNT,
                    });
                    return {
                        board,
                        total: totals.get( board.id ) ?? 0,
                        posts: rows.map( ( row ) => this.toItem( row, board, user ) ),
                    };
                }),
        );

        return { groups };
    }

    //* [더보기]: 게시판 하나의 결과 페이지 (최신순)
    // 대상 게시판 판정을 요약과 같은 함수로 해서, 요약에 없던 게시판(캘린더·권한 없음)은 404
    async searchBoard( user: SearchUser, boardId: number, query: PostSearchPageQueryDto ){
        const board = ( await this.searchableBoards( user ) ).find( ( b ) => b.id === boardId );
        if( !board ){
            throw new NotFoundException('게시판이 없거나 검색할 수 없는 게시판입니다.');
        }

        const where = this.searchWhere( user, query.q, [ board ] );
        const page = await PaginatePage(
            query,
            ( args ) => this.prisma.post.findMany({
                select: searchItemSelect,
                where,
                orderBy: [ { createdAt: 'desc' }, { id: 'desc' } ],
                ...args,
            }),
            () => this.prisma.post.count({ where }),
        );

        return {
            board,
            ...page,
            data: page.data.map( ( row ) => this.toItem( row, board, user ) ),
        };
    }

    //* 검색 대상 게시판: 내비게이션과 같은 읽기 권한 판정 + 검색 가능한 타입
    private async searchableBoards( user: SearchUser ): Promise<SearchBoard[]> {
        const navigation = await this.boardAuthService.getUserBoardNavigate( user );
        const targets = navigation.filter( ( b ) => SEARCHABLE_TYPES.includes( b.type ) );
        if( targets.length === 0 ){
            return [];
        }

        // 내비게이션 응답에는 익명 여부가 없어 따로 읽는다.
        const rows = await this.prisma.board.findMany({
            select: { id: true, isAnonymous: true },
            where: { id: { in: targets.map( ( b ) => b.id ) } },
        });
        const anonymous = new Map( rows.map( ( r ) => [ r.id, r.isAnonymous ] ) );
        const names = new Map( navigation.map( ( b ) => [ b.id, b.name ] ) );

        return targets.map( ( b ) => ({
            id: b.id,
            name: b.name,
            type: b.type,
            isAnonymous: anonymous.get( b.id ) ?? false,
            categoryName: b.parentBoardId !== null ? names.get( b.parentBoardId ) ?? null : null,
        }));
    }

    //* 검색 조건: 제목·본문·작성자 중 하나라도 일치 + 비밀글은 본인 글만
    // 익명 게시판은 작성자로 찾지 않는다. (검색 결과로 누가 썼는지 알 수 있게 되므로)
    private searchWhere( user: SearchUser, q: string, boards: SearchBoard[] ): Prisma.PostWhereInput {
        const namedBoardIds = boards.filter( ( b ) => !b.isAnonymous ).map( ( b ) => b.id );

        const match: Prisma.PostWhereInput[] = [
            { title: { contains: q, mode: 'insensitive' } },
            { contentText: { contains: q, mode: 'insensitive' } },
        ];
        if( namedBoardIds.length > 0 ){
            match.push({
                boardId: { in: namedBoardIds },
                author: {
                    OR: [
                        { name: { contains: q, mode: 'insensitive' } },
                        { nickname: { contains: q, mode: 'insensitive' } },
                    ],
                },
            });
        }

        return {
            boardId: { in: boards.map( ( b ) => b.id ) },
            deleted: false,
            AND: [
                // 게시판 관리자도 남의 비밀글은 검색되지 않는다.
                { OR: [ { isSecret: false }, { authorId: user.id } ] },
                { OR: match },
            ],
        };
    }

    //* 응답 한 줄: 본문 미리보기, 익명 게시판의 남의 글은 작성자를 가린다
    private toItem( row: SearchRow, board: SearchBoard, user: SearchUser ){
        const { contentText, ...rest } = row;
        const item = { ...rest, snippet: this.toSnippet( contentText ) };

        if( board.isAnonymous && row.author.id !== user.id ){
            return { ...item, author: null, authorDepartmentName: null, authorPositionName: null };
        }
        return item;
    }

    //* 본문 앞부분 (줄바꿈·연속 공백은 한 칸으로, 길면 "…")
    // 문자 단위로 자른다. (UTF-16 단위로 자르면 이모지가 깨진다)
    private toSnippet( contentText: string | null ): string | null {
        const text = contentText?.replace( /\s+/g, ' ' ).trim();
        if( !text ){
            return null;
        }
        const chars = Array.from( text );
        return chars.length > SEARCH_SNIPPET_LENGTH
            ? `${chars.slice( 0, SEARCH_SNIPPET_LENGTH ).join('')}…`
            : text;
    }
}
