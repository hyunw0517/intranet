//! 통합검색 e2e (features.md "통합검색")
// - 대상: 읽을 수 있는 일반·공지·앨범 게시판 (캘린더 제외)
// - 제목·본문·작성자 중 하나라도 일치 (OR), 비밀글은 본인 글만 (관리자 포함)
// - 익명 게시판은 작성자로 찾지 않고, 남의 글은 작성자를 가린다
// - 게시판별 최신 5개 + 전체 건수, [더보기]는 같은 조건의 게시판 하나 페이지

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { UserRole } from 'src/generated/prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { createTestUser, loginAs } from './utils/auth';
import { resetDatabase } from './utils/reset-database';

type SearchItem = { id: number; title: string; snippet: string | null; author: { id: number } | null };
type SearchGroup = { board: { id: number; categoryName: string | null }; total: number; posts: SearchItem[] };

describe('통합검색', () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;

    const token = { admin: '', member: '', member2: '', outsider: '' };
    const board = { open: 0, team: 0, anonymous: 0, calendar: 0 };
    const user = { member: 0, member2: 0 };
    let category = 0;

    const http = () => request( app.getHttpServer() );
    const auth = ( t: string ) => ({ Authorization: `Bearer ${t}` });

    const search = async ( t: string, q: string ) =>
        ( ( await http().get( '/boards/search' ).query({ q }).set( auth( t ) ).expect( 200 ) ).body as { groups: SearchGroup[] } ).groups;
    const groupOf = ( groups: SearchGroup[], boardId: number ) => groups.find( ( g ) => g.board.id === boardId );
    const titlesOf = ( groups: SearchGroup[] ) => groups.flatMap( ( g ) => g.posts.map( ( p ) => p.title ) );

    beforeAll( async () => {
        app = await createTestApp();
        prisma = app.get( PrismaService );
        await resetDatabase( prisma );

        const admin = await createTestUser( prisma, UserRole.ADMIN );
        const member = await createTestUser( prisma, UserRole.USER );
        const member2 = await createTestUser( prisma, UserRole.USER );
        const outsider = await createTestUser( prisma, UserRole.USER );
        user.member = member.id;
        user.member2 = member2.id;
        // 작성자 검색용 이름
        await prisma.users.update({ where: { id: member.id }, data: { name: '가나다' } });
        await prisma.users.update({ where: { id: member2.id }, data: { name: '라마바' } });

        const actor = { createdId: admin.id, updatedId: admin.id };
        const dev = await prisma.department.create({ data: { name: '개발팀', sortOrder: 0, ...actor } });
        await prisma.userDepartment.create({ data: { userId: member.id, departmentId: dev.id, isPrimary: true, ...actor } });
        await prisma.userDepartment.create({ data: { userId: member2.id, departmentId: dev.id, isPrimary: true, ...actor } });

        token.admin = await loginAs( app, admin.empNo );
        token.member = await loginAs( app, member.empNo );
        token.member2 = await loginAs( app, member2.empNo );
        token.outsider = await loginAs( app, outsider.empNo );

        const createBoard = async ( body: Record<string, unknown> ) =>
            ( ( await http().post( '/boards' ).set( auth( token.admin ) ).send({ type: 'NORMAL', isAnonymous: false, ...body }).expect( 201 ) ).body as { id: number } ).id;
        const openRule = { authRead: true, authWrite: true, authComment: true };
        const addRule = ( boardId: number, rule: Record<string, unknown> ) =>
            http().post( `/boards/${boardId}/auths` ).set( auth( token.admin ) ).send( rule ).expect( 201 );

        category = await createBoard({ type: 'CATEGORY', name: '사내' });
        board.open = await createBoard({ name: '자유게시판', parentBoardId: category, allowSecret: true });
        await addRule( board.open, openRule );
        board.team = await createBoard({ name: '개발팀 게시판' });
        await addRule( board.team, { departmentId: dev.id, ...openRule } );
        board.anonymous = await createBoard({ name: '익명 게시판', isAnonymous: true });
        await addRule( board.anonymous, openRule );
        board.calendar = await createBoard({ type: 'CALENDAR', name: '일정' });
        await addRule( board.calendar, openRule );

        const write = ( t: string, boardId: number, body: Record<string, unknown> ) =>
            http().post( `/boards/${boardId}/posts` ).set( auth( t ) ).send({ content: '<p>내용</p>', ...body }).expect( 201 );

        // 자유게시판: "검색어"가 든 글 7개 (최신 5개만 묶음에 나온다)
        for( let i = 1; i <= 7; i++ ){
            await write( token.member, board.open, { title: `검색어 글 ${i}` } );
        }
        await write( token.member2, board.open, { title: '본문 일치', content: `<p>앞부분 검색어 ${'가'.repeat( 200 )}</p>` } );
        await write( token.member2, board.open, { title: '관계없는 글' } );
        await write( token.member, board.open, { title: '검색어 비밀글', isSecret: true } );
        await write( token.member, board.team, { title: '팀 검색어' } );
        await write( token.member, board.anonymous, { title: '익명 글' } );
        await write( token.member, board.calendar, {
            title: '검색어 일정',
            eventStartAt: '2026-12-01T10:00:00+09:00', eventEndAt: '2026-12-01T11:00:00+09:00', isAllDay: false,
        });
    }, 30000 );

    afterAll( async () => {
        await app.close();
    });

    it('검색어는 앞뒤 공백을 빼고 2자 이상', async () => {
        await http().get( '/boards/search' ).query({ q: ' 검 ' }).set( auth( token.member ) ).expect( 400 );
        await http().get( '/boards/search' ).set( auth( token.member ) ).expect( 400 );
        await http().get( '/boards/search' ).query({ q: '  검색어  ' }).set( auth( token.member ) ).expect( 200 );
    });

    it('게시판별 묶음: 최신 5개와 전체 건수, 캘린더는 제외', async () => {
        const groups = await search( token.member2, '검색어' );

        const open = groupOf( groups, board.open )!;
        // 검색어 글 7개 + 본문 일치 1개 (member의 비밀글은 제외)
        expect( open.total ).toBe( 8 );
        expect( open.posts ).toHaveLength( 5 );
        expect( open.posts[0].title ).toBe( '본문 일치' );
        expect( open.board.categoryName ).toBe( '사내' );

        expect( groupOf( groups, board.team )?.total ).toBe( 1 );
        expect( groupOf( groups, board.calendar ) ).toBeUndefined();
        expect( titlesOf( groups ) ).not.toContain( '관계없는 글' );
    });

    it('본문 미리보기는 100자까지 자르고 "…"를 붙인다', async () => {
        const open = groupOf( await search( token.member2, '검색어' ), board.open )!;
        const snippet = open.posts.find( ( p ) => p.title === '본문 일치' )!.snippet!;

        expect( snippet.startsWith( '앞부분 검색어 ' ) ).toBe( true );
        expect( snippet.endsWith( '…' ) ).toBe( true );
        expect( Array.from( snippet ) ).toHaveLength( 101 );
    });

    it('읽기 권한이 없는 게시판의 글은 나오지 않는다', async () => {
        const groups = await search( token.outsider, '검색어' );
        expect( groupOf( groups, board.team ) ).toBeUndefined();
        expect( groupOf( groups, board.open ) ).toBeDefined();
    });

    it('비밀글은 본인 글만 (관리자도 남의 비밀글은 검색되지 않는다)', async () => {
        expect( titlesOf( await search( token.member, '비밀글' ) ) ).toContain( '검색어 비밀글' );
        expect( titlesOf( await search( token.member2, '비밀글' ) ) ).not.toContain( '검색어 비밀글' );
        expect( titlesOf( await search( token.admin, '비밀글' ) ) ).not.toContain( '검색어 비밀글' );
    });

    it('작성자 이름으로 찾되, 익명 게시판 글은 작성자로 찾지 않는다', async () => {
        const groups = await search( token.member2, '가나다' );
        expect( groupOf( groups, board.open )?.total ).toBe( 7 );
        expect( groupOf( groups, board.anonymous ) ).toBeUndefined();
    });

    it('익명 게시판의 남의 글은 작성자를 가리고, 본인 글은 보여 준다', async () => {
        const others = groupOf( await search( token.member2, '익명 글' ), board.anonymous )!;
        expect( others.posts[0].author ).toBeNull();

        const mine = groupOf( await search( token.member, '익명 글' ), board.anonymous )!;
        expect( mine.posts[0].author?.id ).toBe( user.member );
    });

    it('[더보기]: 같은 조건으로 게시판 하나를 페이지로 본다', async () => {
        const res = await http().get( `/boards/search/${board.open}` ).query({ q: '검색어', take: 5, page: 2 }).set( auth( token.member2 ) ).expect( 200 );
        const body = res.body as { data: SearchItem[]; meta: { total: number; totalPages: number } };

        expect( body.meta.total ).toBe( 8 );
        expect( body.meta.totalPages ).toBe( 2 );
        expect( body.data ).toHaveLength( 3 );
    });

    it('[더보기]: 페이지 기본값은 1쪽·20개, 정렬 방향은 받지 않는다 (최신순 고정)', async () => {
        const res = await http().get( `/boards/search/${board.open}` ).query({ q: '검색어' }).set( auth( token.member2 ) ).expect( 200 );
        expect( ( res.body as { meta: { page: number; take: number } } ).meta ).toMatchObject({ page: 1, take: 20 });

        await http().get( `/boards/search/${board.open}` ).query({ q: '검색어', order: 'asc' }).set( auth( token.member2 ) ).expect( 400 );
    });

    it('[더보기]: 캘린더·카테고리·읽을 수 없는 게시판은 404', async () => {
        await http().get( `/boards/search/${board.calendar}` ).query({ q: '검색어' }).set( auth( token.member ) ).expect( 404 );
        await http().get( `/boards/search/${category}` ).query({ q: '검색어' }).set( auth( token.member ) ).expect( 404 );
        await http().get( `/boards/search/${board.team}` ).query({ q: '검색어' }).set( auth( token.outsider ) ).expect( 404 );
    });
});
