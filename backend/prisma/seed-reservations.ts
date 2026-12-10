// 시설 예약 mock 데이터 seed (개발용) - 시설 분류·시설·사용 불가 기간 + 2026년 1월 1일 ~ 2027년 4월 30일 예약
// 실행: npx tsx prisma/seed-reservations.ts              (회원 seed·조직이 있어야 한다)
// 미리 보기: npx tsx prisma/seed-reservations.ts --dry-run  (저장하지 않고 건수·월별 분포만 출력)
// 다시 만들기: npx tsx prisma/seed-reservations.ts --reset  (시설 예약 데이터 전체를 지우고 새로 생성)
//
// - --reset은 이 파일이 만든 것만이 아니라 시설 분류·시설·예약·사용 불가 기간 전부와, 그것을 가리키는 알림·감사 로그를 물리 삭제한다.
//   (화면에서 만든 시설·예약도 지워진다)
// - 예약은 분류 규칙을 지킨다: 운영 요일·운영 시간 안, 예약 단위에 맞는 시작·종료, 하루 안, 같은 시설끼리 [시작, 종료) 겹침 없음,
//   사용 불가 기간과 겹치지 않음. 겹침은 DB exclusion constraint가 한 번 더 막는다.
// - 팀 주간 회의는 매주 같은 회의실·같은 시각 반복 예약으로 기간 끝까지 넣는다. 나머지는 지난 날일수록 많고 먼 앞날일수록 적다.
// - 상태: 지난 예약 일부 취소·삭제(관리자), 앞으로의 예약 일부 취소. 알림·감사 로그는 만들지 않는다.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
    AuditTargetType, FacilityReservationStatus, NotificationTargetType, PrismaClient, UserRole, UserStatus,
} from '../src/generated/prisma/client';
import { kstDateString } from '../src/common/util/date.util';

const DRY_RUN = process.argv.includes( '--dry-run' );
const RESET = process.argv.includes( '--reset' );

const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// ── 난수 (고정 시드: 실행할 때마다 같은 배정) ───────────────────────────────
let randomState = 20261211;
function random(){
    randomState = ( randomState * 1103515245 + 12345 ) % 2147483648;
    return randomState / 2147483648;
}
const randInt = ( min: number, max: number ) => min + Math.floor( random() * ( max - min + 1 ) );
const chance = ( p: number ) => random() < p;
const pick = <T>( list: readonly T[] ): T => list[ Math.floor( random() * list.length ) ];

// ── 날짜 (KST "YYYY-MM-DD") ──────────────────────────────────────────────
const NOW = new Date();
const TODAY = kstDateString( NOW );
const START_DATE = '2026-01-01';
const END_DATE = '2027-04-30';
const HOUR = 60 * 60 * 1000;

// 2026년 ~ 2027년 4월 공휴일·대체공휴일 (주말과 겹치는 날은 생략)
const HOLIDAYS = new Set([
    '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-02', '2026-05-05', '2026-05-25', '2026-06-03',
    '2026-08-17', '2026-09-24', '2026-09-25', '2026-09-28', '2026-10-05', '2026-10-09', '2026-12-25',
    '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01',
]);

const pad = ( n: number ) => String( n ).padStart( 2, '0' );
function addDays( date: string, n: number ){
    const [ y, m, d ] = date.split( '-' ).map( Number );
    const next = new Date( Date.UTC( y, m - 1, d + n ) );
    return `${next.getUTCFullYear()}-${pad( next.getUTCMonth() + 1 )}-${pad( next.getUTCDate() )}`;
}
const dayDiff = ( a: string, b: string ) => Math.round( ( Date.parse( `${b}T00:00:00Z` ) - Date.parse( `${a}T00:00:00Z` ) ) / 86400000 );
const isoWeekday = ( date: string ) => new Date( `${date}T00:00:00Z` ).getUTCDay() || 7; // 1 = 월 … 7 = 일
const kst = ( date: string, minute: number ) => new Date( `${date}T${pad( Math.floor( minute / 60 ) )}:${pad( minute % 60 )}:00+09:00` );

const DATES: string[] = [];
for ( let d = START_DATE; d <= END_DATE; d = addDays( d, 1 ) ) DATES.push( d );

// 앞으로의 날짜일수록 예약이 적다 (아직 잡지 않은 일정). 반복 예약(주간 회의)은 이 비율을 쓰지 않는다
function density( date: string ){
    const ahead = dayDiff( TODAY, date );
    if ( ahead <= 0 ) return 1;
    if ( ahead <= 14 ) return 0.75;
    if ( ahead <= 45 ) return 0.4;
    if ( ahead <= 90 ) return 0.2;
    return 0.1;
}

// ── 시설 구성 ───────────────────────────────────────────────────────────
type Kind = 'meeting' | 'hall' | 'vehicle' | 'equipment';

interface CategorySeed {
    kind: Kind;
    name: string;
    slotMinutes: number;
    openMinute: number;
    closeMinute: number;
    operatingDays: number[];
    facilities: { name: string; location: string | null; capacity: number | null; description: string | null; perDay: [ number, number ] }[];
}

// perDay: 평일 하루 예약 건수 범위 (주간 회의 제외)
const CATEGORIES: CategorySeed[] = [
    {
        kind: 'meeting', name: '회의실', slotMinutes: 30, openMinute: 9 * 60, closeMinute: 18 * 60, operatingDays: [ 1, 2, 3, 4, 5 ],
        facilities: [
            { name: '대회의실', location: '본관 3층', capacity: 20, description: '10명 이상 회의에 사용해 주세요. 화상회의 장비가 있습니다.', perDay: [ 1, 3 ] },
            { name: '중회의실 A', location: '본관 3층', capacity: 10, description: null, perDay: [ 2, 4 ] },
            { name: '중회의실 B', location: '본관 3층', capacity: 10, description: null, perDay: [ 2, 4 ] },
            { name: '소회의실 1', location: '본관 4층', capacity: 6, description: null, perDay: [ 2, 5 ] },
            { name: '소회의실 2', location: '본관 4층', capacity: 6, description: null, perDay: [ 2, 5 ] },
            { name: '임원회의실', location: '본관 7층', capacity: 12, description: '임원 회의가 우선입니다. 다른 용도는 비서실과 협의 후 예약해 주세요.', perDay: [ 0, 2 ] },
        ],
    },
    {
        kind: 'hall', name: '교육장·강당', slotMinutes: 60, openMinute: 9 * 60, closeMinute: 21 * 60, operatingDays: [ 1, 2, 3, 4, 5 ],
        facilities: [
            { name: '대강당', location: '본관 1층', capacity: 120, description: '전사 행사·교육용. 음향 장비 사용은 총무팀에 미리 알려 주세요.', perDay: [ 0, 1 ] },
            { name: '교육장 1', location: '본관 2층', capacity: 30, description: 'PC 30대', perDay: [ 0, 2 ] },
            { name: '교육장 2', location: '본관 2층', capacity: 24, description: null, perDay: [ 0, 2 ] },
        ],
    },
    {
        kind: 'vehicle', name: '차량', slotMinutes: 60, openMinute: 0, closeMinute: 24 * 60, operatingDays: [ 1, 2, 3, 4, 5, 6, 7 ],
        facilities: [
            { name: '업무용 승용차 1 (아반떼)', location: '지하 2층 주차장', capacity: 5, description: '하이패스 카드는 차량 안에 있습니다. 반납 시 주행 거리를 기록해 주세요.', perDay: [ 1, 3 ] },
            { name: '업무용 승용차 2 (쏘나타)', location: '지하 2층 주차장', capacity: 5, description: '반납 시 주행 거리를 기록해 주세요.', perDay: [ 1, 3 ] },
            { name: '승합차 (카니발)', location: '지하 2층 주차장', capacity: 9, description: '단체 이동·장비 운반용', perDay: [ 0, 1 ] },
        ],
    },
    {
        kind: 'equipment', name: '장비', slotMinutes: 30, openMinute: 9 * 60, closeMinute: 18 * 60, operatingDays: [ 1, 2, 3, 4, 5 ],
        facilities: [
            { name: '빔프로젝터 1', location: '총무팀 보관', capacity: null, description: 'HDMI·USB-C 젠더 포함', perDay: [ 0, 2 ] },
            { name: '빔프로젝터 2', location: '총무팀 보관', capacity: null, description: null, perDay: [ 0, 1 ] },
            { name: '대여용 노트북 1', location: '총무팀 보관', capacity: null, description: '외부 발표·교육용. 사용 후 개인 파일을 지워 주세요.', perDay: [ 0, 2 ] },
            { name: '대여용 노트북 2', location: '총무팀 보관', capacity: null, description: '외부 발표·교육용. 사용 후 개인 파일을 지워 주세요.', perDay: [ 0, 1 ] },
            { name: '이동식 화상회의 카메라', location: '총무팀 보관', capacity: null, description: null, perDay: [ 0, 1 ] },
        ],
    },
];
const MAX_ADVANCE_DAYS = 150; // 기본 90일이면 seed의 앞날 예약(4월)이 화면 규칙 밖이 된다

// 사용 불가 기간 (하루 단위, [시작일 00:00, 종료일 다음 날 00:00))
const UNAVAILABLE: { facility: string; from: string; to: string; reason: string }[] = [
    { facility: '대회의실', from: '2026-07-20', to: '2026-07-24', reason: '천장 조명·화상회의 장비 교체 공사' },
    { facility: '업무용 승용차 1 (아반떼)', from: '2026-04-06', to: '2026-04-06', reason: '정기 점검' },
    { facility: '승합차 (카니발)', from: '2026-10-12', to: '2026-10-13', reason: '타이어 교체·정기 점검' },
    { facility: '교육장 1', from: '2026-12-21', to: '2026-12-23', reason: 'PC 교체 작업' },
    { facility: '대강당', from: '2027-02-22', to: '2027-02-26', reason: '음향 설비 교체 공사' },
];

// ── 예약 제목 ────────────────────────────────────────────────────────────
const MEETING_TITLES = [
    '{dept} 업무 회의', '{dept} 프로젝트 일정 점검', '{dept} 1:1 면담', '고객사 미팅', '협력사 미팅', '신규 입사자 OJT',
    '분기 실적 리뷰', '{dept} 아이디어 회의', '채용 면접', '보안 점검 회의', '{dept} 코드 리뷰', '제안서 검토 회의', '외부 손님 응대',
];
const EXEC_TITLES = [ '경영 회의', '임원 회의', '투자 검토 회의', '주요 고객사 미팅', '이사회 사전 회의' ];
const HALL_TITLES = [ '신규 입사자 교육', '정보보호 교육', '직무 교육', '개인정보 보호 교육', '사내 세미나', '{dept} 워크숍', '외부 강사 특강', '산업안전 교육', '고객사 교육' ];
const HALL_EVENING_TITLES = [ '사내 스터디', '사내 동호회 모임', '자격증 스터디' ];
const VEHICLE_TITLES = [ '고객사 방문', '현장 점검', '협력사 미팅', '외부 교육 참석', '장비 운반', '관공서 업무', '{dept} 외근', '고객사 설치 지원', '은행 업무' ];
const EQUIPMENT_TITLES = [ '외부 발표', '고객사 시연', '교육용', '세미나 발표', '{dept} 워크숍', '현장 설치 지원', '화상회의' ];
const DESCRIPTIONS = [ null, null, null, null, null, '외부 손님 2명 참석', '자료 준비 필요', '노트북 지참', '간식 준비', '녹화 예정' ];

// 팀 주간 회의: 매주 같은 요일·시각 (60분, 반복 예약)
const WEEKLY: { dept: string; facility: string; weekday: number; start: string }[] = [
    { dept: '개발1팀', facility: '중회의실 A', weekday: 1, start: '10:00' },
    { dept: '개발2팀', facility: '중회의실 B', weekday: 1, start: '10:00' },
    { dept: '인프라팀', facility: '소회의실 1', weekday: 1, start: '14:00' },
    { dept: '정보보안팀', facility: '소회의실 2', weekday: 2, start: '10:00' },
    { dept: '영업팀', facility: '중회의실 A', weekday: 2, start: '09:30' },
    { dept: '마케팅팀', facility: '소회의실 1', weekday: 3, start: '10:00' },
    { dept: '인사팀', facility: '소회의실 2', weekday: 3, start: '15:00' },
    { dept: '전략기획팀', facility: '중회의실 B', weekday: 4, start: '10:00' },
    { dept: '고객지원팀', facility: '소회의실 1', weekday: 4, start: '16:00' },
    { dept: '경영기획팀', facility: '임원회의실', weekday: 1, start: '09:00' },
];

// ── 회원 ────────────────────────────────────────────────────────────────
interface Member { id: number; role: UserRole; joinAt: string; dept: string | null; isLeader: boolean }

async function loadMembers(){
    const users = await prisma.users.findMany({
        where: { deleted: false, status: UserStatus.ACTIVE, role: { in: [ UserRole.USER, UserRole.ADMIN, UserRole.SUPER_ADMIN ] }, joinAt: { not: null } },
        select: {
            id: true, joinAt: true, role: true,
            departments: { where: { isPrimary: true, deleted: false, department: { deleted: false } }, select: { department: { select: { name: true } }, jobTitle: { select: { name: true } } }, take: 1 },
        },
        orderBy: { id: 'asc' },
    });
    return users.map( ( u ): Member => ({
        id: u.id,
        role: u.role,
        joinAt: u.joinAt!.toISOString().slice( 0, 10 ),
        dept: u.departments[0]?.department.name ?? null,
        isLeader: [ '회장', '대표이사', '본부장', '팀장' ].includes( u.departments[0]?.jobTitle?.name ?? '' ),
    }) );
}

// ── 예약 계획 ───────────────────────────────────────────────────────────
interface Plan {
    facility: string;
    userId: number;
    title: string;
    description: string | null;
    date: string;
    start: number; // 분
    end: number;
    status: FacilityReservationStatus;
    deleted: boolean;
    createdAt: Date;
    cancelledAt: Date | null;
}

// 시설·날짜별로 잡힌 시간 ([시작, 종료) 분)
class Book {
    private taken = new Map<string, [ number, number ][]>();

    free( facility: string, date: string, start: number, end: number ){
        return !( this.taken.get( `${facility}|${date}` ) ?? [] ).some( ( [ s, e ] ) => s < end && start < e );
    }

    take( facility: string, date: string, start: number, end: number ){
        const key = `${facility}|${date}`;
        this.taken.set( key, [ ...( this.taken.get( key ) ?? [] ), [ start, end ] ] );
    }
}

const hm = ( value: string ) => Number( value.slice( 0, 2 ) ) * 60 + Number( value.slice( 3, 5 ) );

function buildPlans( members: Member[] ){
    const plans: Plan[] = [];
    const book = new Book();

    // 사용 불가 기간은 미리 잡아 둔다
    for ( const u of UNAVAILABLE ) {
        for ( let d = u.from; d <= u.to; d = addDays( d, 1 ) ) book.take( u.facility, d, 0, 24 * 60 );
    }

    const membersAt = ( date: string ) => members.filter( ( m ) => m.joinAt <= date );
    const leaders = members.filter( ( m ) => m.isLeader );
    const titleFor = ( list: readonly string[], member: Member ) => pick( list ).replace( '{dept}', member.dept ?? '팀' );

    // 상태와 처리 시각: 지난 예약 일부 취소·삭제, 앞으로의 예약 일부 취소
    const push = ( facility: string, member: Member, title: string, date: string, start: number, end: number, createdAt: Date ) => {
        const past = kst( date, start ) <= NOW;
        let status: FacilityReservationStatus = FacilityReservationStatus.RESERVED;
        let deleted = false;
        let cancelledAt: Date | null = null;
        const r = random();
        if ( r < 0.06 ) {
            // 예약한 뒤 ~ 시작 전(지금보다 앞) 사이에 취소
            status = FacilityReservationStatus.CANCELLED;
            const latest = Math.min( kst( date, start ).getTime(), NOW.getTime() ) - 60 * 1000;
            cancelledAt = new Date( createdAt.getTime() + random() * Math.max( latest - createdAt.getTime(), 0 ) );
        } else if ( past && r < 0.075 ) {
            deleted = true;
        }
        plans.push({ facility, userId: member.id, title, description: pick( DESCRIPTIONS ), date, start, end, status, deleted, createdAt, cancelledAt });
        book.take( facility, date, start, end );
    };

    // 예약한 시각: 보통 1~10일 전 업무 시간, 지금보다 앞서게
    const bookedAt = ( date: string, start: number ) => {
        const at = kst( addDays( date, -randInt( 1, 10 ) ), randInt( 9 * 60, 18 * 60 ) );
        const latest = Math.min( kst( date, start ).getTime() - 30 * 60 * 1000, NOW.getTime() - randInt( 1, 48 ) * HOUR );
        return at.getTime() < latest ? at : new Date( latest - randInt( 1, 12 ) * HOUR );
    };

    // ① 팀 주간 회의 (반복 예약: 기간 전체를 한 번에 잡은 것처럼 같은 시각에 생성)
    for ( const w of WEEKLY ) {
        const team = members.filter( ( m ) => m.dept === w.dept );
        if ( team.length === 0 ) continue;
        const owner = team.find( ( m ) => m.isLeader ) ?? team[0];
        const start = hm( w.start );
        // 분기마다 반복 예약으로 한 번에 잡는다 (예약 가능 기간 때문에 1년 치를 한 번에 잡지는 못함): 분기 시작 1~2주 전, 지금보다 앞서게
        const seriesAt = new Map<string, Date>();
        const seriesOf = ( date: string ) => {
            const quarterStart = `${date.slice( 0, 4 )}-${pad( Math.floor( ( Number( date.slice( 5, 7 ) ) - 1 ) / 3 ) * 3 + 1 )}-01`;
            if ( !seriesAt.has( quarterStart ) ) {
                const at = kst( addDays( quarterStart, -randInt( 7, 14 ) ), randInt( 9 * 60, 18 * 60 ) );
                seriesAt.set( quarterStart, at < NOW ? at : new Date( NOW.getTime() - randInt( 1, 72 ) * HOUR ) );
            }
            return seriesAt.get( quarterStart )!;
        };
        for ( const date of DATES ) {
            if ( isoWeekday( date ) !== w.weekday || HOLIDAYS.has( date ) ) continue;
            if ( !book.free( w.facility, date, start, start + 60 ) ) continue;
            push( w.facility, owner, `${w.dept} 주간 회의`, date, start, start + 60, seriesOf( date ) );
        }
    }

    // ② 시설별 일반 예약
    for ( const category of CATEGORIES ) {
        for ( const facility of category.facilities ) {
            for ( const date of DATES ) {
                const weekday = isoWeekday( date );
                if ( !category.operatingDays.includes( weekday ) ) continue;
                const offDay = weekday >= 6 || HOLIDAYS.has( date );
                if ( offDay && category.kind !== 'vehicle' ) continue;
                const available = membersAt( date );
                if ( available.length === 0 ) continue;

                // 차량은 주말·공휴일에 가끔만, 금요일은 조금 적게
                let base = offDay ? ( chance( 0.12 ) ? 1 : 0 ) : randInt( facility.perDay[0], facility.perDay[1] );
                if ( weekday === 5 && base > 0 && chance( 0.3 ) ) base--;
                const expected = base * density( date );
                const count = Math.floor( expected ) + ( chance( expected % 1 ) ? 1 : 0 );

                for ( let i = 0, tries = 0; i < count && tries < 15; tries++ ) {
                    const slot = pickSlot( category, facility.name, offDay );
                    if ( !book.free( facility.name, date, slot.start, slot.end ) ) continue;
                    const member = facility.name === '임원회의실' ? pick( leaders.length > 0 ? leaders : available ) : pick( available );
                    const title = category.kind === 'meeting'
                        ? titleFor( facility.name === '임원회의실' ? EXEC_TITLES : MEETING_TITLES, member )
                        : category.kind === 'hall'
                            ? titleFor( slot.start >= 18 * 60 ? HALL_EVENING_TITLES : HALL_TITLES, member )
                            : titleFor( category.kind === 'vehicle' ? VEHICLE_TITLES : EQUIPMENT_TITLES, member );
                    push( facility.name, member, title, date, slot.start, slot.end, bookedAt( date, slot.start ) );
                    i++;
                }
            }
        }
    }

    return plans;
}

// 분류별 시간대: 예약 단위에 맞고 운영 시간 안
function pickSlot( category: CategorySeed, facility: string, offDay: boolean ){
    const unit = category.slotMinutes;
    const align = ( minute: number ) => category.openMinute + Math.round( ( minute - category.openMinute ) / unit ) * unit;
    let start: number;
    let length: number;
    switch ( category.kind ) {
        case 'meeting':
            length = pick( [ 30, 60, 60, 60, 90, 120 ] );
            start = align( randInt( 9 * 60, 17 * 60 ) );
            break;
        case 'hall':
            if ( chance( 0.15 ) ) { start = 19 * 60; length = 120; break; } // 저녁 스터디·동호회
            length = facility === '대강당' ? pick( [ 60, 120, 120, 180 ] ) : pick( [ 120, 180, 240, 540 ] );
            start = length === 540 ? 9 * 60 : align( randInt( 9 * 60, 15 * 60 ) );
            break;
        case 'vehicle':
            length = offDay ? pick( [ 240, 480, 600 ] ) : pick( [ 120, 180, 240, 240, 360, 480, 600 ] );
            start = align( randInt( 7 * 60, 14 * 60 ) );
            break;
        case 'equipment':
            length = pick( [ 60, 120, 120, 180, 240 ] );
            start = align( randInt( 9 * 60, 15 * 60 ) );
            break;
    }
    const end = Math.min( start + length, category.closeMinute );
    return { start, end: Math.max( end, start + unit ) };
}

// ── 실행 ────────────────────────────────────────────────────────────────
async function resetAll(){
    const [ reservationIds, facilityIds, categoryIds ] = await Promise.all([
        prisma.facilityReservation.findMany({ select: { id: true } }).then( ( rows ) => rows.map( ( r ) => r.id ) ),
        prisma.facility.findMany({ select: { id: true } }).then( ( rows ) => rows.map( ( r ) => r.id ) ),
        prisma.facilityCategory.findMany({ select: { id: true } }).then( ( rows ) => rows.map( ( r ) => r.id ) ),
    ]);
    // 알림·감사 로그는 FK 없는 다형 참조라 함께 지운다 (없는 대상을 가리키지 않게)
    const [ notifications, audits ] = await prisma.$transaction([
        prisma.notification.deleteMany({ where: { targetType: NotificationTargetType.FACILITY_RESERVATION } }),
        prisma.audit.deleteMany({ where: { targetType: { in: [ AuditTargetType.FACILITY_RESERVATION, AuditTargetType.FACILITY, AuditTargetType.FACILITY_CATEGORY ] } } }),
        prisma.facilityReservation.deleteMany(),
        prisma.facilityUnavailable.deleteMany(),
        prisma.facility.deleteMany(),
        prisma.facilityCategory.deleteMany(),
    ]);
    console.log( `--reset: 분류 ${categoryIds.length}개, 시설 ${facilityIds.length}개, 예약 ${reservationIds.length}건 삭제 (알림 ${notifications.count}건, 감사 로그 ${audits.count}건 포함)` );
}

async function main(){
    console.log( `기준일 ${TODAY} (KST), 예약 기간 ${START_DATE} ~ ${END_DATE}` );

    const existing = await prisma.facilityCategory.count();
    if ( existing > 0 && !RESET && !DRY_RUN ) {
        console.log( `시설 분류가 이미 ${existing}개 있어 중단합니다. 다시 만들려면 --reset (시설 예약 데이터 전체를 지웁니다)` );
        return;
    }

    const members = await loadMembers();
    // 시설 관리자: 총무팀장 → 슈퍼관리자 → 관리자 순
    const admin = members.find( ( m ) => m.dept === '총무팀' && m.isLeader )
        ?? members.find( ( m ) => m.role === UserRole.SUPER_ADMIN )
        ?? members.find( ( m ) => m.role === UserRole.ADMIN );
    if ( !admin ) throw new Error( '시설을 만들 관리자 회원이 없습니다. 회원 seed를 먼저 실행하세요.' );

    const plans = buildPlans( members );

    // 집계 출력
    const byFacility = new Map<string, number>();
    const byMonth = new Map<string, number>();
    let cancelled = 0;
    let deleted = 0;
    for ( const p of plans ) {
        byFacility.set( p.facility, ( byFacility.get( p.facility ) ?? 0 ) + 1 );
        byMonth.set( p.date.slice( 0, 7 ), ( byMonth.get( p.date.slice( 0, 7 ) ) ?? 0 ) + 1 );
        if ( p.status === FacilityReservationStatus.CANCELLED ) cancelled++;
        if ( p.deleted ) deleted++;
    }
    console.log( `분류 ${CATEGORIES.length}개, 시설 ${byFacility.size}개, 예약 ${plans.length}건 (취소 ${cancelled}, 삭제 ${deleted}), 사용 불가 기간 ${UNAVAILABLE.length}건` );
    console.log( '시설별', Object.fromEntries( byFacility ) );
    console.log( '월별', Object.fromEntries( [ ...byMonth ].sort() ) );

    if ( DRY_RUN ) {
        console.log( '--dry-run: 저장하지 않았습니다.' );
        return;
    }

    if ( RESET ) await resetAll();

    // 분류·시설은 예약 기간 시작 전에 관리자가 만든 것으로 둔다
    const setupAt = kst( addDays( START_DATE, -20 ), 10 * 60 );
    const audit = { createdAt: setupAt, createdId: admin.id, updatedAt: setupAt, updatedId: admin.id };
    const facilityIds = new Map<string, number>();
    for ( const [ index, c ] of CATEGORIES.entries() ) {
        const category = await prisma.facilityCategory.create({
            data: {
                name: c.name, sortOrder: index, slotMinutes: c.slotMinutes, openMinute: c.openMinute, closeMinute: c.closeMinute,
                operatingDays: c.operatingDays, maxAdvanceDays: MAX_ADVANCE_DAYS, ...audit,
            },
            select: { id: true },
        });
        for ( const f of c.facilities ) {
            const facility = await prisma.facility.create({
                data: { categoryId: category.id, name: f.name, location: f.location, capacity: f.capacity, description: f.description, ...audit },
                select: { id: true },
            });
            facilityIds.set( f.name, facility.id );
        }
    }

    await prisma.facilityUnavailable.createMany({
        data: UNAVAILABLE.map( ( u ) => {
            const at = kst( addDays( u.from, -randInt( 7, 20 ) ), 10 * 60 );
            return {
                facilityId: facilityIds.get( u.facility )!, startAt: kst( u.from, 0 ), endAt: kst( addDays( u.to, 1 ), 0 ), reason: u.reason,
                createdAt: at, createdId: admin.id, updatedAt: at, updatedId: admin.id,
            };
        }),
    });

    const rows = plans.map( ( p ) => {
        const startAt = kst( p.date, p.start );
        const deletedAt = p.deleted ? new Date( Math.min( startAt.getTime() + randInt( 1, 72 ) * HOUR, NOW.getTime() - 60 * 1000 ) ) : null;
        const updatedAt = deletedAt ?? p.cancelledAt ?? p.createdAt;
        return {
            facilityId: facilityIds.get( p.facility )!,
            userId: p.userId,
            title: p.title,
            description: p.description,
            startAt,
            endAt: kst( p.date, p.end ),
            status: p.status,
            createdAt: p.createdAt,
            createdId: p.userId,
            updatedAt,
            updatedId: p.deleted ? admin.id : p.userId,
            deleted: p.deleted,
            deletedAt,
            deletedId: p.deleted ? admin.id : null,
        };
    });
    for ( let i = 0; i < rows.length; i += 1000 ) {
        await prisma.facilityReservation.createMany({ data: rows.slice( i, i + 1000 ) });
    }
    console.log( `저장 완료: 예약 ${rows.length}건` );
}

main()
    .catch( ( e ) => { console.error( e ); process.exitCode = 1; } )
    .finally( () => prisma.$disconnect() );
