// 대시보드 팝업 seed (데모용) - 데모 사이트 안내 팝업 1개
// 실행: npx tsx prisma/seed-popups.ts             (DB 컨테이너가 떠 있고 관리자 회원이 있어야 한다)
// 미리 보기: npx tsx prisma/seed-popups.ts --dry-run   (저장하지 않고 만들지·고칠지만 출력)
//
// - 같은 제목의 팝업(삭제되지 않은 것)이 있으면 새로 만들지 않고 본문·기간·대상을 아래 값으로 다시 맞춘다. (여러 번 실행해도 하나)
// - 본문은 sanitizeEditorHtml로 정제해서 저장한다. (화면·API로 저장한 것과 같은 형태)
// - 운영 서버에서는 돌리지 않는다. 서버는 배포 후 관리자 화면에서 같은 문구로 등록하고 데모 기준 덤프를 다시 뜬다(docs/deploy.md).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, UserRole } from '../src/generated/prisma/client';
import { sanitizeEditorHtml } from '../src/common/util/sanitize-html.util';

const DRY_RUN = process.argv.includes('--dry-run');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const DEMO_POPUP = {
    title: '데모 사이트 안내',
    content: [
        '<p>이 사이트는 포트폴리오로 만든 <strong>기관 인트라넷 데모</strong>입니다. 등록된 회원, 프로젝트, 게시판 등은 모두 임의로 생성된 데이터입니다.</p>',
        '<ul>',
        '<li><p><strong>데이터는 매일 새벽 4시에 롤백됩니다.</strong> 작성한 글, 결재, 예약은 다음 날 사라집니다.</p></li>',
        '<li><p>실제 개인정보나 업무 자료는 입력하지 않는 걸 권장합니다.</p></li>',
        '</ul>',
        '<p>참고 사이트: GitHub(<a href="https://github.com/hyunw0517/intranet">https://github.com/hyunw0517/intranet</a>)</p>',
    ].join(''),
    link: null,
    // 노출 조건은 시작 <= 지금 < 종료 (KST로 적는다)
    startAt: new Date('2026-12-22T00:00:00+09:00'),
    endAt: new Date('2027-03-31T23:59:00+09:00'),
};

async function main(){
    const { html } = sanitizeEditorHtml( DEMO_POPUP.content );
    if( !html ){
        throw new Error('정제 후 본문이 비었습니다.');
    }

    // 작성자: 가장 먼저 만든 슈퍼관리자(없으면 관리자)
    const actor = await prisma.users.findFirst({
        select: { id: true, empNo: true },
        where: { role: { in: [ UserRole.SUPER_ADMIN, UserRole.ADMIN ] }, deleted: false },
        orderBy: [ { role: 'desc' }, { id: 'asc' } ],
    });
    if( !actor ){
        throw new Error('관리자 회원이 없습니다. 회원 seed나 seed-super-admin.ts를 먼저 실행하세요.');
    }

    const existing = await prisma.popup.findFirst({
        select: { id: true },
        where: { title: DEMO_POPUP.title, deleted: false },
        orderBy: { id: 'asc' },
    });

    const data = { content: html, link: DEMO_POPUP.link, startAt: DEMO_POPUP.startAt, endAt: DEMO_POPUP.endAt, updatedId: actor.id };

    if( DRY_RUN ){
        console.log( existing ? `[미리 보기] 팝업 ${existing.id} 다시 맞춤 예정` : '[미리 보기] 팝업 새로 만들 예정' );
        console.log( `작성자 ${actor.empNo}, 기간 ${DEMO_POPUP.startAt.toISOString()} ~ ${DEMO_POPUP.endAt.toISOString()}, 대상 전체` );
        return;
    }

    if( existing ){
        await prisma.$transaction([
            prisma.popup.update({ where: { id: existing.id }, data }),
            prisma.popupDepartment.deleteMany({ where: { popupId: existing.id } }), // 대상 전체
        ]);
        console.log( `팝업 ${existing.id} "${DEMO_POPUP.title}" 다시 맞춤` );
        return;
    }

    const created = await prisma.popup.create({
        select: { id: true },
        data: { title: DEMO_POPUP.title, ...data, createdId: actor.id },
    });
    console.log( `팝업 ${created.id} "${DEMO_POPUP.title}" 생성 (작성자 ${actor.empNo})` );
}

main()
    .catch( ( e ) => {
        console.error( e );
        process.exitCode = 1;
    })
    .finally( () => prisma.$disconnect() );
