import { Controller, Get, Param, ParseIntPipe, Query } from "@nestjs/common";
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from "src/auth/decorator/roles.decorator";
import { User } from "src/auth/decorator/user.decorator";
import { UserRole, Users } from "src/generated/prisma/client";
import { PostSearchPageQueryDto, PostSearchQueryDto } from "./dto/post-search-query.dto";
import { PostSearchPageResponse, PostSearchResponse } from "./dto/post-response.dto";
import { PostSearchService } from "./post-search.service";

//* 통합검색 (게시판 글)
// 'search'가 BoardsController의 ':boardId'보다 먼저 등록돼야 해서 BoardsModule에서 앞에 둔다.
@ApiTags('Search (통합검색)')
@Controller('boards/search')
export class PostSearchController {

    constructor(
        private readonly postSearchService: PostSearchService,
    ){}

    @Get()
    @Roles(UserRole.USER)
    @ApiOperation({ summary: '통합검색 (게시판별 묶음)', description: '읽을 수 있는 일반·공지·앨범 게시판(캘린더 제외)에서 제목·본문·작성자 중 하나라도 일치하는 글. 결과가 있는 게시판만 사이드바 순서로, 게시판마다 전체 건수와 최신 5개를 준다. 비밀글은 본인 글만(관리자 포함), 익명 게시판은 작성자로 찾지 않고 남의 글은 작성자를 가린다.' })
    @ApiBadRequestResponse({ description: '검색어가 2~50자가 아님 (앞뒤 공백 제외)' })
    search(
        @User() user: Pick<Users, 'id' | 'role' | 'adminPermissions'>,
        @Query() query: PostSearchQueryDto,
    ): Promise<PostSearchResponse> {
        return this.postSearchService.search( user, query.q );
    }

    @Get(':boardId')
    @Roles(UserRole.USER)
    @ApiOperation({ summary: '통합검색 [더보기] (게시판 하나)', description: '통합검색과 같은 조건으로 게시판 하나의 결과를 페이지로 준다(최신순).' })
    @ApiBadRequestResponse({ description: '검색어가 2~50자가 아님, 페이지 쿼리 검증 실패' })
    @ApiNotFoundResponse({ description: '게시판이 없음, 읽기 권한이 없음, 또는 검색 대상이 아닌 게시판(캘린더·카테고리)' })
    searchBoard(
        @User() user: Pick<Users, 'id' | 'role' | 'adminPermissions'>,
        @Param('boardId', ParseIntPipe) boardId: number,
        @Query() query: PostSearchPageQueryDto,
    ): Promise<PostSearchPageResponse> {
        return this.postSearchService.searchBoard( user, boardId, query );
    }
}
