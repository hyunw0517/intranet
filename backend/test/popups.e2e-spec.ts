//! 팝업 API e2e (docs/design/features.md "팝업")
// - 관리: POPUPS 기능을 가진 관리자만, 기간 검사, link는 사이트 안 주소만, 본문 정제·이미지 연결, 삭제 시 이미지도 삭제
// - GET /common/popups/active: 기간 안 + 대상 부서(없으면 전체, 상위 부서를 고르면 하위 부서 포함), 최근에 시작한 것부터
// - 수정은 보낸 필드만 (null은 400), 삭제되지 않은 행만 조건부 UPDATE, 감사 로그

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AdminPermission, AuditActionType, AuditTargetType, FileTargetType, UserRole } from 'src/generated/prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_IMAGE_URL_PREFIX } from 'src/common/const/file.const';
import { createTestApp } from './utils/app';
import { createTestUser, loginAs } from './utils/auth';
import { resetDatabase } from './utils/reset-database';

interface PopupBody { id: number; title: string; content?: string; link: string | null; departments: { id: number; name: string; deleted: boolean }[] }
interface ActivePopup { id: number; title: string }

const HOUR = 60 * 60 * 1000;
const iso = ( offsetMs: number ) => new Date( Date.now() + offsetMs ).toISOString();

describe('팝업 API', () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;

    const token = { popupAdmin: '', superAdmin: '', boardAdmin: '', devMember: '', salesMember: '', noDeptMember: '', dualMember: '', guest: '' };
    const dept = { tech: 0, dev: 0, sales: 0, removed: 0 };
    let popupAdminId = 0;

    const http = () => request( app.getHttpServer() );
    const auth = ( value: string ) => ({ Authorization: `Bearer ${value}` });
    const createPopup = ( body: Record<string, unknown>, as = token.popupAdmin ) =>
        http().post( '/common/popups' ).set( auth( as ) ).send({
            title: '팝업',
            content: '<p>내용</p>',
            startAt: iso( -HOUR ),
            endAt: iso( HOUR ),
            ...body,
        });
    const activeTitles = async ( as: string, sort = true ) => {
        const res = await http().get( '/common/popups/active' ).set( auth( as ) ).expect( 200 );
        const titles = ( res.body as ActivePopup[] ).map( ( p ) => p.title );
        return sort ? titles.sort() : titles;
    };
    const patchPopup = ( id: number, body: Record<string, unknown> ) =>
        http().patch( `/common/popups/${id}` ).set( auth( token.popupAdmin ) ).send( body );
    const deletePopup = ( id: number ) => http().delete( `/common/popups/${id}` ).set( auth( token.popupAdmin ) );
    const popupAudits = ( targetId: number ) => prisma.audit.findMany({
        where: { targetType: AuditTargetType.POPUP, targetId },
        orderBy: { id: 'asc' },
    });

    beforeAll( async () => {
        app = await createTestApp();
        prisma = app.get( PrismaService );
        await resetDatabase( prisma );

        const popupAdmin = await createTestUser( prisma, UserRole.ADMIN, [ AdminPermission.POPUPS ] );
        const superAdmin = await createTestUser( prisma, UserRole.SUPER_ADMIN );
        const boardAdmin = await createTestUser( prisma, UserRole.ADMIN, [ AdminPermission.BOARDS ] );
        const devMember = await createTestUser( prisma );
        const salesMember = await createTestUser( prisma );
        const noDeptMember = await createTestUser( prisma );
        const dualMember = await createTestUser( prisma );   // 겸직: 영업팀 + 개발팀
        const guest = await createTestUser( prisma, UserRole.GUEST );
        popupAdminId = popupAdmin.id;

        // 기술본부 ─ 개발팀 / 영업팀(별도 최상위) / 삭제된 부서
        const base = { createdId: popupAdmin.id, updatedId: popupAdmin.id };
        dept.tech = ( await prisma.department.create({ data: { name: '기술본부', ...base } }) ).id;
        dept.dev = ( await prisma.department.create({ data: { name: '개발팀', parentDepartmentId: dept.tech, ...base } }) ).id;
        dept.sales = ( await prisma.department.create({ data: { name: '영업팀', ...base } }) ).id;
        dept.removed = ( await prisma.department.create({ data: { name: '없어진팀', deleted: true, ...base } }) ).id;

        await prisma.userDepartment.createMany({
            data: [
                { userId: devMember.id, departmentId: dept.dev, isPrimary: true, ...base },
                { userId: salesMember.id, departmentId: dept.sales, isPrimary: true, ...base },
                { userId: dualMember.id, departmentId: dept.sales, isPrimary: true, ...base },
                { userId: dualMember.id, departmentId: dept.dev, isPrimary: false, ...base },
            ],
        });

        token.popupAdmin = await loginAs( app, popupAdmin.empNo );
        token.superAdmin = await loginAs( app, superAdmin.empNo );
        token.boardAdmin = await loginAs( app, boardAdmin.empNo );
        token.devMember = await loginAs( app, devMember.empNo );
        token.salesMember = await loginAs( app, salesMember.empNo );
        token.noDeptMember = await loginAs( app, noDeptMember.empNo );
        token.dualMember = await loginAs( app, dualMember.empNo );
        token.guest = await loginAs( app, guest.empNo );
    });

    afterAll( async () => {
        await app.close();
    });

    describe('권한', () => {
        it('관리 API는 POPUPS 기능이 없으면 403, 로그인하지 않으면 401', async () => {
            await http().get( '/common/popups' ).expect( 401 );
            await http().get( '/common/popups' ).set( auth( token.devMember ) ).expect( 403 );
            await http().get( '/common/popups' ).set( auth( token.boardAdmin ) ).expect( 403 );
            await createPopup( {}, token.boardAdmin ).expect( 403 );
        });

        it('슈퍼관리자는 기능 지정 없이 관리한다', async () => {
            await http().get( '/common/popups' ).set( auth( token.superAdmin ) ).expect( 200 );
        });

        it('노출 중인 팝업 조회는 USER 이상 (GUEST는 403)', async () => {
            await http().get( '/common/popups/active' ).set( auth( token.guest ) ).expect( 403 );
            await http().get( '/common/popups/active' ).set( auth( token.noDeptMember ) ).expect( 200 );
        });
    });

    describe('입력 검사', () => {
        it('종료가 시작보다 늦지 않으면 400', async () => {
            const at = iso( HOUR );
            await createPopup({ startAt: at, endAt: at }).expect( 400 );
        });

        it('link는 사이트 안 주소만 받는다', async () => {
            // 탭·공백: 브라우저가 URL에서 탭을 지워 '/\t/evil.com'이 //evil.com(외부)이 된다
            for ( const link of [ 'https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', '/\t/evil.com', '/\n/evil.com', '/a b' ] ) {
                await createPopup({ link }).expect( 400 );
            }
            const res = await createPopup({ title: '링크', link: '/boards/1/posts/2' }).expect( 201 );
            expect( ( res.body as PopupBody ).link ).toBe( '/boards/1/posts/2' );

            const empty = await createPopup({ title: '빈 링크', link: '' }).expect( 201 );
            expect( ( empty.body as PopupBody ).link ).toBeNull();
        });

        it('정제 후 빈 본문이면 400 (스크립트만 있는 본문 포함)', async () => {
            await createPopup({ content: '<p>   </p>' }).expect( 400 );
            await createPopup({ content: '<script>alert(1)</script>' }).expect( 400 );
        });

        it('없거나 삭제된 부서는 400', async () => {
            await createPopup({ departmentIds: [ 9999 ] }).expect( 400 );
            await createPopup({ departmentIds: [ dept.removed ] }).expect( 400 );
        });

        it('수정에서 필수 값을 null로 보내면 400이고 팝업은 그대로다 (link만 null = 없음)', async () => {
            const res = await createPopup({ title: 'null 검사', link: '/mypage', departmentIds: [ dept.sales ] }).expect( 201 );
            const id = ( res.body as PopupBody ).id;

            for ( const key of [ 'title', 'content', 'startAt', 'endAt', 'departmentIds' ] ) {
                await patchPopup( id, { [key]: null } ).expect( 400 );
            }
            const detail = await http().get( `/common/popups/${id}` ).set( auth( token.popupAdmin ) ).expect( 200 );
            expect( detail.body ).toMatchObject({ title: 'null 검사', link: '/mypage', departments: [ { id: dept.sales } ] });

            const cleared = await patchPopup( id, { link: null } ).expect( 200 );
            expect( ( cleared.body as PopupBody ).link ).toBeNull();
        });
    });

    describe('감사 로그·삭제', () => {
        it('생성·수정·삭제를 POPUP 대상으로 남기고, 수정은 바뀐 필드만 남긴다', async () => {
            const res = await createPopup({ title: '감사 전' }).expect( 201 );
            const id = ( res.body as PopupBody ).id;

            await patchPopup( id, { title: '감사 후', link: '' } ).expect( 200 );
            await deletePopup( id ).expect( 200 );

            const audits = await popupAudits( id );
            expect( audits.map( ( a ) => a.actionType ) ).toEqual([ AuditActionType.CREATE, AuditActionType.UPDATE, AuditActionType.DELETE ]);
            // link는 원래 없음(null) → '' 도 없음이라 바뀌지 않은 것으로 본다
            expect( ( audits[1].detail as { changes: Record<string, unknown> } ).changes ).toEqual({
                title: { before: '감사 전', after: '감사 후' },
            });
        });

        it('삭제된 팝업은 수정·삭제가 404이고, 동시에 두 번 지우면 한쪽만 성공한다', async () => {
            const res = await createPopup({ title: '동시 삭제' }).expect( 201 );
            const id = ( res.body as PopupBody ).id;

            const results = await Promise.all([ deletePopup( id ), deletePopup( id ) ]);
            expect( results.map( ( r ) => r.status ).sort() ).toEqual([ 200, 404 ]);
            expect( ( await popupAudits( id ) ).filter( ( a ) => a.actionType === AuditActionType.DELETE ) ).toHaveLength( 1 );

            await patchPopup( id, { title: '살리기' } ).expect( 404 );
            await deletePopup( id ).expect( 404 );
        });
    });

    describe('본문 이미지', () => {
        const imageName = ( n: number ) => `00000000-0000-4000-8000-${String( n ).padStart( 12, '0' )}.png`;
        const addImage = ( n: number, createdId: number ) => prisma.files.create({
            data: {
                originalName: `${n}.png`,
                storedName: imageName( n ),
                path: `images/2026/12/${imageName( n )}`,
                size: 10,
                mimeType: 'image/png',
                createdId,
                updatedId: createdId,
            },
        });

        it('내가 올린 이미지는 연결하고, 남의 미연결 이미지는 본문에서 지운다', async () => {
            const mine = await addImage( 1, popupAdminId );
            const others = await addImage( 2, popupAdminId + 1000 );

            const content = `<p>본문</p><img src="${PUBLIC_IMAGE_URL_PREFIX}${mine.storedName}"><img src="${PUBLIC_IMAGE_URL_PREFIX}${others.storedName}">`;
            const res = await createPopup({ title: '이미지', content }).expect( 201 );
            const popup = res.body as PopupBody;

            expect( popup.content ).toContain( mine.storedName );
            expect( popup.content ).not.toContain( others.storedName );
            await expect( prisma.files.findUnique({ where: { id: mine.id } }) ).resolves.toMatchObject({ targetType: FileTargetType.POPUP_IMAGE, targetId: popup.id });

            // 삭제하면 본문 이미지도 soft delete
            await http().delete( `/common/popups/${popup.id}` ).set( auth( token.popupAdmin ) ).expect( 200 );
            await expect( prisma.files.findUnique({ where: { id: mine.id } }) ).resolves.toMatchObject({ deleted: true });
            await http().get( `/common/popups/${popup.id}` ).set( auth( token.popupAdmin ) ).expect( 404 );
        });

        it('수정에서 본문에서 뺀 이미지는 삭제하고, 남은 이미지는 연결을 유지한다', async () => {
            const keep = await addImage( 3, popupAdminId );
            const drop = await addImage( 4, popupAdminId );
            const img = ( name: string ) => `<img src="${PUBLIC_IMAGE_URL_PREFIX}${name}">`;

            const res = await createPopup({ title: '이미지 수정', content: `<p>본문</p>${img( keep.storedName )}${img( drop.storedName )}` }).expect( 201 );
            const id = ( res.body as PopupBody ).id;

            await patchPopup( id, { content: `<p>본문</p>${img( keep.storedName )}` } ).expect( 200 );

            await expect( prisma.files.findUnique({ where: { id: drop.id } }) ).resolves.toMatchObject({ deleted: true });
            await expect( prisma.files.findUnique({ where: { id: keep.id } }) ).resolves.toMatchObject({ deleted: false, targetType: FileTargetType.POPUP_IMAGE, targetId: id });
        });

        it('다른 대상에 이미 연결된 이미지는 본문에서 지우고, 그 연결은 바꾸지 않는다', async () => {
            const linked = await addImage( 5, popupAdminId );
            await prisma.files.update({ where: { id: linked.id }, data: { targetType: FileTargetType.POST_IMAGE, targetId: 777 } });

            const res = await createPopup({ title: '남의 이미지', content: `<p>본문</p><img src="${PUBLIC_IMAGE_URL_PREFIX}${linked.storedName}">` }).expect( 201 );

            expect( ( res.body as PopupBody ).content ).not.toContain( linked.storedName );
            await expect( prisma.files.findUnique({ where: { id: linked.id } }) ).resolves.toMatchObject({ targetType: FileTargetType.POST_IMAGE, targetId: 777, deleted: false });
        });
    });

    describe('GET /common/popups/active', () => {
        beforeAll( async () => {
            await prisma.popup.updateMany({ data: { deleted: true } });

            await createPopup({ title: '전체' }).expect( 201 );
            await createPopup({ title: '기술본부', departmentIds: [ dept.tech ] }).expect( 201 );
            await createPopup({ title: '영업팀', departmentIds: [ dept.sales ] }).expect( 201 );
            await createPopup({ title: '개발+영업', departmentIds: [ dept.sales, dept.dev ] }).expect( 201 );
            await createPopup({ title: '예정', startAt: iso( HOUR ), endAt: iso( 2 * HOUR ) }).expect( 201 );
            await createPopup({ title: '종료', startAt: iso( -2 * HOUR ), endAt: iso( -HOUR ) }).expect( 201 );
        });

        it('상위 부서(기술본부)를 고르면 하위 부서(개발팀) 회원에게도 보인다', async () => {
            expect( await activeTitles( token.devMember ) ).toEqual( [ '개발+영업', '기술본부', '전체' ].sort() );
        });

        it('대상이 아닌 부서·소속 없는 회원에게는 전체 팝업만 보인다', async () => {
            expect( await activeTitles( token.salesMember ) ).toEqual( [ '개발+영업', '영업팀', '전체' ].sort() );
            expect( await activeTitles( token.noDeptMember ) ).toEqual( [ '전체' ] );
        });

        it('겸직 회원은 소속 부서 중 하나만 맞아도 보인다', async () => {
            expect( await activeTitles( token.dualMember ) ).toEqual( [ '개발+영업', '기술본부', '영업팀', '전체' ].sort() );
        });

        it('기간 밖(예정·종료)과 삭제된 팝업은 보이지 않는다', async () => {
            const titles = await activeTitles( token.superAdmin );
            expect( titles ).not.toContain( '예정' );
            expect( titles ).not.toContain( '종료' );
            expect( titles ).not.toContain( '이미지' );
        });

        it('수정으로 대상을 비우면 전체에게 보이고, 기간을 앞당기면 내려간다', async () => {
            const target = await prisma.popup.findFirstOrThrow({ where: { title: '영업팀', deleted: false } });

            await http().patch( `/common/popups/${target.id}` ).set( auth( token.popupAdmin ) ).send({ departmentIds: [] }).expect( 200 );
            expect( await activeTitles( token.noDeptMember ) ).toContain( '영업팀' );

            // 종료만 시작보다 앞으로 보내면 기존 시작과 합쳐 검사해 400
            await http().patch( `/common/popups/${target.id}` ).set( auth( token.popupAdmin ) ).send({ endAt: iso( -2 * HOUR ) }).expect( 400 );

            await http().patch( `/common/popups/${target.id}` ).set( auth( token.popupAdmin ) )
                .send({ startAt: iso( -2 * HOUR ), endAt: iso( -HOUR ) }).expect( 200 );
            expect( await activeTitles( token.noDeptMember ) ).not.toContain( '영업팀' );
        });

        it('대상 부서가 삭제되면 관리 화면에 deleted로 보이고, 누구에게도 맞지 않는다', async () => {
            const res = await createPopup({ title: '삭제될 부서', departmentIds: [ dept.sales ] }).expect( 201 );
            await prisma.department.update({ where: { id: dept.sales }, data: { deleted: true } });

            const detail = await http().get( `/common/popups/${( res.body as PopupBody ).id}` ).set( auth( token.popupAdmin ) ).expect( 200 );
            expect( ( detail.body as PopupBody ).departments ).toEqual([ { id: dept.sales, name: '영업팀', deleted: true } ]);
            expect( await activeTitles( token.salesMember ) ).not.toContain( '삭제될 부서' );
            expect( await activeTitles( token.noDeptMember ) ).not.toContain( '삭제될 부서' );

            await prisma.department.update({ where: { id: dept.sales }, data: { deleted: false } });
        });

        it('최근에 시작한 팝업부터 준다', async () => {
            await prisma.popup.updateMany({ data: { deleted: true } });
            await createPopup({ title: '3시간 전', startAt: iso( -3 * HOUR ) }).expect( 201 );
            await createPopup({ title: '1시간 전', startAt: iso( -HOUR ) }).expect( 201 );
            await createPopup({ title: '2시간 전', startAt: iso( -2 * HOUR ) }).expect( 201 );

            expect( await activeTitles( token.noDeptMember, false ) ).toEqual([ '1시간 전', '2시간 전', '3시간 전' ]);
        });
    });
});
