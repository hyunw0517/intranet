// 채팅 mock 데이터 seed (개발용) - 최근 90일 ~ 실행 시각의 채팅방·참여자·메시지·읽음 위치
// 실행: npx tsx prisma/seed-chats.ts              (회원 seed·조직이 있어야 한다. 프로젝트 방은 과제 관리 seed가 있으면 만든다)
// 미리 보기: npx tsx prisma/seed-chats.ts --dry-run  (저장하지 않고 방·메시지 건수만 출력)
// 다시 만들기: npx tsx prisma/seed-chats.ts --reset  (채팅 데이터 전체를 지우고 새로 생성)
//
// - --reset은 이 파일이 만든 것만이 아니라 채팅방·참여자·메시지·수정 이력 전부와 채팅 감사 로그(CHAT_ROOM)를 물리 삭제한다.
//   파일 메시지에 연결된 파일 행은 삭제 표시(soft delete)만 하고 저장소의 실제 파일은 둔다.
// - 방: 팀 단체방(주 소속 팀원 전원) / 진행 중 프로젝트 단체방(참여자) / 사적 단체방(입사 동기·점심·동호회) / 1:1 방(같은 팀·팀장·프로젝트 동료)
// - 서비스 규칙을 따른다: 1:1은 directKeyOf로 두 사람당 방 하나, 그룹 생성·초대·나가기·방장 변경은 서비스와 같은 문구의 시스템 메시지,
//   수정은 보낸 뒤 5분 안(ChatMessageEdit에 수정 전 내용), 삭제는 soft delete, 보낸 사람의 읽음 위치는 자기 메시지 이후.
// - 메시지는 텍스트·시스템만 (파일 메시지는 저장소에 실제 파일이 있어야 해서 만들지 않는다). 일부 방은 안 읽은 메시지가 남는다.
// - 채팅은 알림을 만들지 않는다. 감사 로그도 만들지 않는다. (지난 일을 한꺼번에 넣는 데이터라)
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
    AuditTargetType, ChatMessageType, ChatRoomMemberRole, ChatRoomType, FileTargetType, PrismaClient, ProjectMemberRole, ProjectStatus, UserRole, UserStatus,
} from '../src/generated/prisma/client';
import { kstDateString } from '../src/common/util/date.util';
import { CHAT_GROUP_NAME_MAX_LENGTH, directKeyOf } from '../src/chats/const/chat.const';
import { defaultGroupName } from '../src/chats/util/chat-room-name.util';

const DRY_RUN = process.argv.includes( '--dry-run' );
const RESET = process.argv.includes( '--reset' );

const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// ── 난수 (고정 시드: 실행할 때마다 같은 배정) ───────────────────────────────
let randomState = 20261212;
function random(){
    randomState = ( randomState * 1103515245 + 12345 ) % 2147483648;
    return randomState / 2147483648;
}
const randInt = ( min: number, max: number ) => min + Math.floor( random() * ( max - min + 1 ) );
const chance = ( p: number ) => random() < p;
const pick = <T>( list: readonly T[] ): T => list[ Math.floor( random() * list.length ) ];
function sample<T>( list: readonly T[], n: number ){
    const copy = [ ...list ];
    for ( let i = copy.length - 1; i > 0; i-- ) {
        const j = Math.floor( random() * ( i + 1 ) );
        [ copy[i], copy[j] ] = [ copy[j], copy[i] ];
    }
    return copy.slice( 0, n );
}

// ── 날짜 (KST "YYYY-MM-DD") ──────────────────────────────────────────────
const NOW = new Date();
const TODAY = kstDateString( NOW );
const MINUTE = 60 * 1000;
const PERIOD_DAYS = 90;

const HOLIDAYS = new Set([
    '2026-08-17', '2026-09-24', '2026-09-25', '2026-09-28', '2026-10-05', '2026-10-09', '2026-12-25',
    '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01',
]);

const pad = ( n: number ) => String( n ).padStart( 2, '0' );
function addDays( date: string, n: number ){
    const [ y, m, d ] = date.split( '-' ).map( Number );
    const next = new Date( Date.UTC( y, m - 1, d + n ) );
    return `${next.getUTCFullYear()}-${pad( next.getUTCMonth() + 1 )}-${pad( next.getUTCDate() )}`;
}
const isoWeekday = ( date: string ) => new Date( `${date}T00:00:00Z` ).getUTCDay() || 7;
const isWorkday = ( date: string ) => isoWeekday( date ) <= 5 && !HOLIDAYS.has( date );
const kst = ( date: string, minute: number ) => new Date( `${date}T${pad( Math.floor( minute / 60 ) )}:${pad( minute % 60 )}:00+09:00` );

const START_DATE = addDays( TODAY, -PERIOD_DAYS );
const DATES: string[] = [];
for ( let d = START_DATE; d <= TODAY; d = addDays( d, 1 ) ) DATES.push( d );

// ── 대화 묶음 ───────────────────────────────────────────────────────────
// 한 줄 = "화자:내용". 화자 L = 방장(팀장·PM), A·B·C = 서로 다른 참여자. 1:1 방은 A·B 두 사람.
// {B} = B의 이름, {project} = 프로젝트 이름, {dept} = 팀 이름
const TEAM_THREADS = [
    [ 'L:내일 오전 10시 주간 회의 있습니다. 진행 중인 업무 한 줄씩 정리해서 와 주세요.', 'A:네 알겠습니다.', 'B:확인했습니다!' ],
    [ 'L:이번 주 금요일까지 월간 보고 자료 공유 폴더에 올려 주세요.', 'A:넵', 'B:목요일까지 올리겠습니다.', 'C:확인했습니다.' ],
    [ 'A:혹시 회의실 예약하신 분 계세요? 3시에 쓰려고 하는데 비어 있나요?', 'B:소회의실 1 비어 있는 것 같아요.', 'A:감사합니다! 예약했어요.' ],
    [ 'L:오늘 오후에 신규 입사자 OJT 있습니다. {B}님이 시스템 안내 부탁드려요.', 'B:네 준비해 두겠습니다.' ],
    [ 'A:커피 사러 가는데 필요하신 분?', 'B:저 아이스 아메리카노 부탁드려요 🙏', 'C:저는 라떼요!', 'A:넵 금방 다녀올게요' ],
    [ 'L:다음 주 수요일 팀 회식입니다. 못 오시는 분은 미리 말씀해 주세요.', 'A:참석합니다!', 'B:저는 그날 외근이라 늦게 합류할게요.', 'C:참석이요' ],
    [ 'A:VPN이 갑자기 안 붙는데 저만 그런가요?', 'B:저도 아까 끊겼어요. 인프라팀에 문의해 볼게요.', 'B:지금은 다시 됩니다.', 'A:저도 됐어요. 감사합니다.' ],
    [ 'L:오늘 다들 고생 많으셨습니다. 조심히 들어가세요.', 'A:고생하셨습니다!', 'B:내일 뵙겠습니다.' ],
    [ 'A:연차 사용 계획 공유 시트 업데이트했습니다. 겹치는 날 있으면 조정 부탁드려요.', 'L:확인했어요. 둘째 주는 두 명까지만 부탁드립니다.' ],
    [ 'B:점심 메뉴 추천 받습니다', 'C:어제 생긴 국밥집 괜찮대요', 'A:국밥 좋아요', 'B:12시에 1층에서 봬요' ],
    [ 'L:고객사 요청으로 일정이 하루 당겨졌습니다. 오늘 오후에 잠깐 모일게요.', 'A:몇 시쯤일까요?', 'L:3시 반에 중회의실 A로 오세요.', 'B:넵' ],
    [ 'A:회의록 공유드립니다. 빠진 내용 있으면 말씀해 주세요.', 'L:정리 감사합니다. 액션 아이템 담당자만 추가해 주세요.', 'A:추가했습니다.' ],
    [ 'C:내일 오전 반차입니다. 급한 일은 {B}님께 부탁드려 두었어요.', 'B:네 제가 보고 있을게요.', 'L:확인했어요.' ],
    [ 'L:보안 교육 이번 주까지 이수해야 합니다. 아직 안 하신 분 챙겨 주세요.', 'A:저 아직이에요. 오늘 할게요.', 'B:완료했습니다.' ],
    [ 'A:프린터 용지 떨어졌어요 ㅠ', 'B:총무팀에 요청해 둘게요.' ],
];
const PROJECT_THREADS = [
    [ 'L:{project} 이번 주 일정 공유드립니다. 금요일까지 1차 개발 마무리 목표입니다.', 'A:API 쪽은 목요일 오전까지 가능합니다.', 'B:화면은 금요일 오전에 연동해 보겠습니다.' ],
    [ 'A:고객사에서 요구사항 변경 메일 왔습니다. 정리해서 공유할게요.', 'L:변경 범위 보고 일정 영향 있는지 같이 봐요.', 'A:네 오후에 정리해서 올리겠습니다.' ],
    [ 'B:개발 서버 배포 완료했습니다. 확인 부탁드려요.', 'A:확인했습니다. 로그인 쪽 이상 없어요.', 'L:수고했어요.' ],
    [ 'L:내일 고객사 중간보고입니다. 발표 자료 오늘 중으로 검토해 주세요.', 'A:2장 일정표 날짜만 수정하면 될 것 같습니다.', 'B:데모 시나리오 한 번 더 돌려 볼게요.' ],
    [ 'A:테스트 중에 결제 연동에서 오류 하나 나왔습니다. 이슈 등록했어요.', 'B:제가 볼게요. 재현 방법 적어 주셔서 감사합니다.', 'B:수정해서 다시 올렸습니다.', 'A:확인했습니다 👍' ],
    [ 'L:협력사 산출물 오늘 들어왔습니다. 검수 담당 나눠서 보죠.', 'A:저는 설계서 볼게요.', 'C:저는 테스트 결과서 맡겠습니다.' ],
    [ 'B:이번 스프린트 회고 내일 4시에 할까요?', 'L:좋아요. 의견은 미리 보드에 적어 주세요.' ],
    [ 'A:운영 이관 체크리스트 초안 올렸습니다.', 'L:좋네요. 백업 절차만 보강해 주세요.', 'A:넵 반영하겠습니다.' ],
];
const LUNCH_THREADS = [
    [ 'A:오늘 점심 어디 갈까요?', 'B:짬뽕 어때요?', 'C:좋아요', 'A:11시 50분에 로비에서 봬요' ],
    [ 'B:오늘은 도시락 싸 왔어요 ㅎㅎ', 'A:저도 오늘은 간단히 먹을게요.' ],
    [ 'C:새로 생긴 샐러드집 가 보실 분?', 'A:저요!', 'B:저는 오늘 미팅이 있어서 패스할게요 ㅠ' ],
    [ 'A:비 오는데 배달시킬까요?', 'B:찬성입니다', 'C:김치찌개 어때요?', 'A:주문했어요. 12시 10분 도착 예정이요.' ],
    [ 'B:금요일엔 돈가스죠', 'C:ㅋㅋ 좋아요', 'A:12시에 출발합시다' ],
];
const SOCIAL_THREADS = [
    [ 'A:이번 주 토요일 아침 8시 한강 러닝 어떠세요?', 'B:참여합니다!', 'C:저는 이번 주는 쉬어 갈게요.', 'A:다음엔 꼭 같이 뛰어요' ],
    [ 'B:오늘 퇴근하고 가볍게 5km 뛰실 분?', 'A:저 갈게요', 'C:7시에 회사 앞에서 봬요' ],
    [ 'A:오랜만에 동기 모임 한번 하죠!', 'B:좋아요. 다음 주 목요일 어때요?', 'C:목요일 가능합니다', 'A:장소는 제가 알아볼게요' ],
    [ 'C:다들 연말 휴가 계획 있으세요?', 'A:저는 제주도 가요 ✈️', 'B:부럽네요. 저는 집에서 쉬려고요.' ],
    [ 'B:주말에 마라톤 완주했습니다 🏃', 'A:와 축하드려요!', 'C:대단하세요 👏' ],
];
const DIRECT_THREADS = [
    [ 'A:{B}님, 혹시 지금 잠깐 통화 가능하세요?', 'B:네 가능합니다.' ],
    [ 'A:어제 말씀하신 자료 메일로 보냈습니다.', 'B:감사합니다! 확인해 볼게요.' ],
    [ 'A:오늘 회의 몇 시였죠?', 'B:3시요. 중회의실 B입니다.', 'A:감사합니다 🙏' ],
    [ 'A:결재 올렸는데 확인 부탁드립니다.', 'B:네 보고 처리할게요.', 'B:승인했습니다.' ],
    [ 'A:점심 같이 하실래요?', 'B:좋아요. 12시에 봬요.' ],
    [ 'A:내일 외근이라 오전에 연락이 늦을 수 있어요.', 'B:네 알겠습니다. 급한 건 문자 드릴게요.' ],
    [ 'A:{B}님 혹시 이 부분 어떻게 처리하셨는지 여쭤봐도 될까요?', 'B:네 어떤 부분이요?', 'A:배치 작업 재시도 설정이요.', 'B:설정 파일에 예시 있어요. 링크 보내 드릴게요.', 'A:감사합니다!' ],
    [ 'A:지난번에 도와주셔서 감사했어요. 커피 한잔 사겠습니다 ☕', 'B:아니에요 ㅎㅎ 언제든지요' ],
    [ 'A:휴가 기간 동안 제 업무 부탁드려도 될까요?', 'B:네 인수인계 문서만 주세요.', 'A:오늘 중으로 정리해서 드릴게요.' ],
    [ 'A:보고서 검토 다 하셨나요?', 'B:거의 다 봤어요. 30분 안에 회신 드릴게요.' ],
    [ 'A:퇴근 전에 잠깐 자리로 와 주실 수 있나요?', 'B:네 5분 뒤에 갈게요.' ],
    [ 'A:내일 출근 조금 늦을 것 같습니다. 병원 들렀다 갈게요.', 'B:네 알겠어요. 몸조리 잘하세요.' ],
];
// 5분 안에 고친 메시지의 수정 전 내용 (오타)
const typo = ( text: string ) => ( text.length > 6 ? `${text.slice( 0, -2 )}${text.slice( -1 )}` : `${text}ㅇ` );

// ── 회원 ────────────────────────────────────────────────────────────────
interface Member { id: number; name: string; joinAt: string; dept: string | null; isLeader: boolean }

// ── 방 계획 ─────────────────────────────────────────────────────────────
type Kind = 'team' | 'project' | 'lunch' | 'social' | 'direct';

interface MessagePlan { senderId: number; type: ChatMessageType; content: string; at: Date; editedFrom?: string; editedAt?: Date; deletedAt?: Date }
interface MemberPlan { member: Member; role: ChatRoomMemberRole; joinedAt: Date; leftAt: Date | null; readUntil: Date | null } // readUntil: 이 시각까지 읽음 (null = 다 읽음)
interface RoomPlan { kind: Kind; type: ChatRoomType; name: string | null; createdBy: Member; createdAt: Date; members: MemberPlan[]; messages: MessagePlan[]; vars: Record<string, string> }

const userName = ( m: Member ) => m.name;
const joinNames = ( members: Member[] ) => members.map( userName ).join( ', ' );

function groupRoom( kind: Kind, name: string | null, owner: Member, others: Member[], createdAt: Date, vars: Record<string, string> = {} ): RoomPlan {
    const members: MemberPlan[] = [
        { member: owner, role: ChatRoomMemberRole.OWNER, joinedAt: createdAt, leftAt: null, readUntil: null },
        ...others.map( ( m ) => ({ member: m, role: ChatRoomMemberRole.MEMBER, joinedAt: createdAt, leftAt: null, readUntil: null }) ),
    ];
    const roomName = ( name ?? defaultGroupName( [ owner, ...others ].map( userName ) ) ).slice( 0, CHAT_GROUP_NAME_MAX_LENGTH );
    return {
        kind, type: ChatRoomType.GROUP, name: roomName, createdBy: owner, createdAt, members, vars,
        messages: [ { senderId: owner.id, type: ChatMessageType.SYSTEM, content: `${owner.name}님이 ${joinNames( others )}님과 채팅방을 만들었습니다.`, at: createdAt } ],
    };
}

// 업무 시간 중 임의 시각 (사적 방은 저녁도)
function threadStart( date: string, kind: Kind ){
    if ( kind === 'lunch' ) return kst( date, randInt( 11 * 60 + 10, 11 * 60 + 50 ) );
    if ( kind === 'social' && chance( 0.5 ) ) return kst( date, randInt( 18 * 60 + 30, 22 * 60 ) );
    return kst( date, randInt( 8 * 60 + 40, 18 * 60 + 30 ) );
}

// 하루에 대화 묶음이 생길 확률
const ACTIVITY: Record<Kind, number> = { team: 0.55, project: 0.45, lunch: 0.5, social: 0.12, direct: 0.07 };
const THREADS: Record<Kind, string[][]> = { team: TEAM_THREADS, project: PROJECT_THREADS, lunch: LUNCH_THREADS, social: SOCIAL_THREADS, direct: DIRECT_THREADS };

function fillMessages( room: RoomPlan ){
    const activeAt = ( at: Date ) => room.members.filter( ( m ) => m.joinedAt <= at && ( !m.leftAt || m.leftAt > at ) );
    for ( const date of DATES ) {
        const day = kst( date, 0 );
        if ( day < new Date( room.createdAt.getTime() - 24 * 60 * MINUTE ) ) continue;
        const workday = isWorkday( date );
        if ( !workday && room.kind !== 'social' && room.kind !== 'direct' ) continue;
        const p = ACTIVITY[room.kind] * ( workday ? 1 : 0.3 );
        if ( !chance( p ) ) continue;

        let at = threadStart( date, room.kind );
        if ( at <= room.createdAt ) continue;
        const active = activeAt( at );
        if ( active.length < 2 ) continue;
        const owner = active.find( ( m ) => m.role === ChatRoomMemberRole.OWNER )?.member;
        const others = sample( active.map( ( m ) => m.member ), 4 );
        const speakers: Record<string, Member> = room.type === ChatRoomType.DIRECT
            ? ( chance( 0.5 ) ? { A: active[0].member, B: active[1].member } : { A: active[1].member, B: active[0].member } )
            : { L: owner ?? others[0], A: others[0], B: others[1], C: others[2] ?? others[0] };
        const thread = pick( THREADS[room.kind] );
        for ( const line of thread ) {
            const sender = speakers[line[0]] ?? others[0];
            const content = line.slice( 2 ).replaceAll( '{B}', speakers.B.name ).replaceAll( '{project}', room.vars.project ?? '' ).replaceAll( '{dept}', room.vars.dept ?? '' );
            if ( at >= NOW ) break;
            const message: MessagePlan = { senderId: sender.id, type: ChatMessageType.TEXT, content, at };
            const r = random();
            if ( r < 0.04 ) {
                message.editedFrom = typo( content );
                message.editedAt = new Date( Math.min( at.getTime() + randInt( 1, 4 ) * MINUTE, NOW.getTime() - 1000 ) );
            } else if ( r < 0.05 ) {
                message.deletedAt = new Date( Math.min( at.getTime() + randInt( 1, 4 ) * MINUTE, NOW.getTime() - 1000 ) );
            }
            room.messages.push( message );
            at = new Date( at.getTime() + randInt( 1, 12 ) * MINUTE + randInt( 0, 59 ) * 1000 );
        }
    }
}

// 방 안의 사건: 나중에 들어온 팀원 초대, 나가기(방장이면 다음 방장)
function addEvents( room: RoomPlan ){
    if ( room.type !== ChatRoomType.GROUP ) return;
    const owner = room.members.find( ( m ) => m.role === ChatRoomMemberRole.OWNER )!;
    // 방을 만든 뒤 입사한 사람은 입사 다음 날 방장이 초대
    for ( const m of room.members ) {
        const joinedCompany = kst( addDays( m.member.joinAt, 1 ), 10 * 60 );
        if ( m === owner || joinedCompany <= room.createdAt || joinedCompany >= NOW ) continue;
        m.joinedAt = joinedCompany;
        room.messages.push({ senderId: owner.member.id, type: ChatMessageType.SYSTEM, content: `${owner.member.name}님이 ${m.member.name}님을 초대했습니다.`, at: joinedCompany });
    }
    // 생성 메시지에는 처음부터 있던 사람만
    const initial = room.members.filter( ( m ) => m !== owner && m.joinedAt.getTime() === room.createdAt.getTime() ).map( ( m ) => m.member );
    room.messages[0].content = `${owner.member.name}님이 ${joinNames( initial )}님과 채팅방을 만들었습니다.`;
    // 사적 방은 가끔 한 명이 나간다 (방장이면 가장 오래 참여한 사람이 방장)
    if ( ( room.kind === 'social' || room.kind === 'lunch' ) && room.members.length > 3 && chance( 0.5 ) ) {
        const leaving = pick( room.members );
        const at = new Date( room.createdAt.getTime() + ( NOW.getTime() - room.createdAt.getTime() ) * ( 0.4 + random() * 0.4 ) );
        leaving.leftAt = at;
        room.messages.push({ senderId: leaving.member.id, type: ChatMessageType.SYSTEM, content: `${leaving.member.name}님이 나갔습니다.`, at });
        if ( leaving.role === ChatRoomMemberRole.OWNER ) {
            leaving.role = ChatRoomMemberRole.MEMBER;
            const next = room.members.filter( ( m ) => !m.leftAt ).sort( ( a, b ) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.member.id - b.member.id )[0];
            next.role = ChatRoomMemberRole.OWNER;
            room.messages.push({ senderId: leaving.member.id, type: ChatMessageType.SYSTEM, content: `${next.member.name}님이 방장이 되었습니다.`, at: new Date( at.getTime() + 1000 ) });
        }
    }
}

// 읽음: 대부분 다 읽음, 일부는 최근 몇 시간~며칠 분을 안 읽음
function planReads( room: RoomPlan ){
    const last = room.messages.at( -1 )?.at;
    if ( !last ) return;
    for ( const m of room.members ) {
        if ( m.leftAt ) continue;
        const unreadChance = room.type === ChatRoomType.DIRECT ? 0.25 : 0.35;
        if ( chance( unreadChance ) ) m.readUntil = new Date( last.getTime() - randInt( 1, 72 ) * 60 * MINUTE );
    }
}

function buildRooms( members: Member[], projects: { name: string; members: { userId: number; role: ProjectMemberRole }[] }[] ){
    const rooms: RoomPlan[] = [];
    const byId = new Map( members.map( ( m ) => [ m.id, m ] ) );
    const roomStart = kst( START_DATE, 9 * 60 + 30 );
    const createdAround = ( base: Date ) => new Date( base.getTime() + randInt( 0, 20 ) * 24 * 60 * MINUTE + randInt( 0, 480 ) * MINUTE );

    // ① 팀 단체방: 주 소속이 같은 사람 3명 이상, 팀장이 방장 (없으면 그 부서 첫 사람)
    const byDept = new Map<string, Member[]>();
    for ( const m of members ) if ( m.dept ) byDept.set( m.dept, [ ...( byDept.get( m.dept ) ?? [] ), m ] );
    for ( const [ dept, list ] of byDept ) {
        if ( list.length < 3 ) continue;
        const owner = list.find( ( m ) => m.isLeader ) ?? list[0];
        rooms.push( groupRoom( 'team', dept, owner, list.filter( ( m ) => m !== owner ), createdAround( roomStart ), { dept } ) );
    }

    // ② 진행 중 프로젝트 단체방: PM이 방장
    for ( const p of projects ) {
        const list = p.members.map( ( pm ) => byId.get( pm.userId ) ).filter( ( m ): m is Member => !!m );
        if ( list.length < 3 ) continue;
        const pmId = p.members.find( ( pm ) => pm.role === ProjectMemberRole.MANAGER )?.userId;
        const owner = list.find( ( m ) => m.id === pmId ) ?? list[0];
        rooms.push( groupRoom( 'project', p.name, owner, list.filter( ( m ) => m !== owner ), createdAround( roomStart ), { project: p.name } ) );
    }

    // ③ 사적 단체방: 최근 입사 동기, 점심 모임, 러닝 동호회 (이름 없이 만든 방은 참여자 이름으로)
    const years = [ ...new Set( members.map( ( m ) => m.joinAt.slice( 0, 4 ) ) ) ].sort().reverse();
    for ( const year of years.slice( 0, 2 ) ) {
        const cohort = members.filter( ( m ) => m.joinAt.startsWith( year ) && !m.isLeader );
        if ( cohort.length < 3 ) continue;
        const list = sample( cohort, Math.min( cohort.length, 8 ) );
        rooms.push( groupRoom( 'social', `${year} 입사 동기`, list[0], list.slice( 1 ), createdAround( roomStart ) ) );
    }
    for ( let i = 0; i < 3; i++ ) {
        const list = sample( members.filter( ( m ) => !m.isLeader ), randInt( 4, 6 ) );
        rooms.push( groupRoom( 'lunch', i === 0 ? '점심 메뉴 고민방' : null, list[0], list.slice( 1 ), createdAround( roomStart ) ) );
    }
    const runners = sample( members, 7 );
    rooms.push( groupRoom( 'social', '사내 러닝 동호회', runners[0], runners.slice( 1 ), createdAround( roomStart ) ) );

    // ④ 1:1 방: 같은 팀 동료·팀장, 프로젝트 동료 (두 사람당 하나)
    const pairs = new Set<string>();
    const addDirect = ( a: Member, b: Member ) => {
        const key = directKeyOf( a.id, b.id );
        if ( a.id === b.id || pairs.has( key ) ) return;
        pairs.add( key );
        const createdAt = createdAround( roomStart );
        rooms.push({
            kind: 'direct', type: ChatRoomType.DIRECT, name: null, createdBy: a, createdAt, vars: { directKey: key }, messages: [],
            members: [ a, b ].map( ( m ) => ({ member: m, role: ChatRoomMemberRole.MEMBER, joinedAt: createdAt, leftAt: null, readUntil: null }) ),
        });
    };
    for ( const list of byDept.values() ) {
        const leader = list.find( ( m ) => m.isLeader );
        for ( const m of list ) {
            if ( leader && m !== leader && chance( 0.6 ) ) addDirect( m, leader );
            for ( const peer of sample( list.filter( ( x ) => x !== m ), randInt( 0, 2 ) ) ) addDirect( m, peer );
        }
    }
    for ( const p of projects ) {
        const list = p.members.map( ( pm ) => byId.get( pm.userId ) ).filter( ( m ): m is Member => !!m );
        for ( let i = 0; i < Math.min( 3, list.length ); i++ ) {
            const [ a, b ] = sample( list, 2 );
            if ( a && b ) addDirect( a, b );
        }
    }

    for ( const room of rooms ) {
        // 방을 만든 뒤 입사한 사람 반영 (1:1은 둘 다 입사한 뒤에 만든 것으로)
        if ( room.type === ChatRoomType.DIRECT ) {
            const latestJoin = kst( addDays( room.members.map( ( m ) => m.member.joinAt ).sort().at( -1 )!, 1 ), 10 * 60 );
            if ( latestJoin > room.createdAt ) room.createdAt = latestJoin;
            for ( const m of room.members ) m.joinedAt = room.createdAt;
        }
        addEvents( room );
        room.messages.sort( ( a, b ) => a.at.getTime() - b.at.getTime() );
        fillMessages( room );
        room.messages.sort( ( a, b ) => a.at.getTime() - b.at.getTime() );
        planReads( room );
    }
    // 메시지가 하나도 없는 1:1 방은 만들지 않는다 (서비스도 대화를 열 때만 생김)
    return rooms.filter( ( r ) => r.type === ChatRoomType.GROUP || r.messages.length > 0 );
}

// ── 실행 ────────────────────────────────────────────────────────────────
async function resetAll(){
    const [ rooms, messages ] = await Promise.all([ prisma.chatRoom.count(), prisma.chatMessage.count() ]);
    const [ audits, files ] = await prisma.$transaction([
        prisma.audit.deleteMany({ where: { targetType: AuditTargetType.CHAT_ROOM } }),
        // 파일 행은 지우지 않고 삭제 표시만 (저장소의 실제 파일은 그대로)
        prisma.files.updateMany({ where: { targetType: FileTargetType.CHAT_MESSAGE, deleted: false }, data: { deleted: true, deletedAt: NOW } }),
        prisma.chatMessageEdit.deleteMany(),
        prisma.chatRoomMember.deleteMany(),
        prisma.chatMessage.deleteMany(),
        prisma.chatRoom.deleteMany(),
    ]);
    console.log( `--reset: 채팅방 ${rooms}개, 메시지 ${messages}건 삭제 (감사 로그 ${audits.count}건, 파일 ${files.count}건 삭제 표시)` );
}

async function main(){
    console.log( `기준일 ${TODAY} (KST), 메시지 기간 ${START_DATE} ~ 지금` );

    const existing = await prisma.chatRoom.count();
    if ( existing > 0 && !RESET && !DRY_RUN ) {
        console.log( `채팅방이 이미 ${existing}개 있어 중단합니다. 다시 만들려면 --reset (채팅 데이터 전체를 지웁니다)` );
        return;
    }

    // 채팅 대상과 같은 조건: USER 이상, 재직, 삭제 안 됨
    const users = await prisma.users.findMany({
        where: { deleted: false, status: UserStatus.ACTIVE, role: { in: [ UserRole.USER, UserRole.ADMIN, UserRole.SUPER_ADMIN ] }, joinAt: { not: null } },
        select: {
            id: true, name: true, joinAt: true,
            departments: { where: { isPrimary: true, deleted: false, department: { deleted: false } }, select: { department: { select: { name: true } }, jobTitle: { select: { name: true } } }, take: 1 },
        },
        orderBy: { id: 'asc' },
    });
    const members: Member[] = users.map( ( u ) => ({
        id: u.id, name: u.name, joinAt: u.joinAt!.toISOString().slice( 0, 10 ),
        dept: u.departments[0]?.department.name ?? null,
        isLeader: [ '회장', '대표이사', '본부장', '팀장' ].includes( u.departments[0]?.jobTitle?.name ?? '' ),
    }) );

    const projects = await prisma.project.findMany({
        where: { deleted: false, status: ProjectStatus.IN_PROGRESS },
        select: { name: true, members: { where: { deleted: false }, select: { userId: true, role: true } } },
        orderBy: { id: 'asc' },
    });
    if ( projects.length === 0 ) console.log( '진행 중 프로젝트가 없어 프로젝트 단체방은 만들지 않습니다. (과제 관리 seed를 먼저 돌리면 생깁니다)' );

    const rooms = buildRooms( members, projects );

    // 집계 출력
    const count = ( kind: Kind ) => rooms.filter( ( r ) => r.kind === kind ).length;
    const messages = rooms.flatMap( ( r ) => r.messages );
    console.log( `채팅방 ${rooms.length}개 (팀 ${count( 'team' )}, 프로젝트 ${count( 'project' )}, 점심 ${count( 'lunch' )}, 사적 ${count( 'social' )}, 1:1 ${count( 'direct' )})` );
    console.log( `메시지 ${messages.length}건 (시스템 ${messages.filter( ( m ) => m.type === ChatMessageType.SYSTEM ).length}, 수정 ${messages.filter( ( m ) => m.editedAt ).length}, 삭제 ${messages.filter( ( m ) => m.deletedAt ).length})` );
    console.log( `안 읽은 메시지가 남은 참여자 ${rooms.flatMap( ( r ) => r.members ).filter( ( m ) => m.readUntil ).length}명분` );

    if ( DRY_RUN ) {
        console.log( '--dry-run: 저장하지 않았습니다.' );
        return;
    }

    if ( RESET ) await resetAll();

    let saved = 0;
    for ( const room of rooms ) {
        await prisma.$transaction( async ( tx ) => {
            const lastAt = room.messages.at( -1 )?.at ?? room.createdAt;
            const created = await tx.chatRoom.create({
                data: {
                    type: room.type, name: room.name, directKey: room.vars.directKey ?? null, lastMessageAt: room.messages.length > 0 ? lastAt : null,
                    createdAt: room.createdAt, createdId: room.createdBy.id, updatedAt: lastAt,
                    members: { create: room.members.map( ( m ) => ({ userId: m.member.id, role: m.role, joinedAt: m.joinedAt, leftAt: m.leftAt }) ) },
                },
                select: { id: true },
            });
            if ( room.messages.length === 0 ) return;

            // 시간순으로 넣으므로 id도 시간순이다 (읽음 위치·커서가 id 기준)
            const rows = await tx.chatMessage.createManyAndReturn({
                data: room.messages.map( ( m ) => ({
                    chatRoomId: created.id, senderId: m.senderId, type: m.type, content: m.content,
                    createdAt: m.at, updatedAt: m.deletedAt ?? m.editedAt ?? m.at, editedAt: m.editedAt ?? null,
                    deleted: !!m.deletedAt, deletedAt: m.deletedAt ?? null, deletedId: m.deletedAt ? m.senderId : null,
                }) ),
                select: { id: true },
            });
            const ids = rows.map( ( r ) => r.id ).sort( ( a, b ) => a - b );

            const edits = room.messages.flatMap( ( m, i ) => ( m.editedFrom ? [ { messageId: ids[i], content: m.editedFrom, createdAt: m.editedAt! } ] : [] ) );
            if ( edits.length > 0 ) await tx.chatMessageEdit.createMany({ data: edits });

            // 읽음 위치: 읽은 시각까지의 마지막 메시지, 단 내가 보낸 마지막 메시지보다 앞일 수 없다
            for ( const m of room.members ) {
                const visible = room.messages.map( ( msg, i ) => ({ msg, id: ids[i] }) ).filter( ( x ) => x.msg.at >= m.joinedAt && ( !m.leftAt || x.msg.at <= m.leftAt ) );
                const readUntil = m.readUntil ?? m.leftAt;
                const read = readUntil ? visible.filter( ( x ) => x.msg.at <= readUntil ) : visible;
                const ownLast = visible.filter( ( x ) => x.msg.senderId === m.member.id ).at( -1 )?.id ?? null;
                const lastRead = Math.max( read.at( -1 )?.id ?? 0, ownLast ?? 0 );
                if ( lastRead > 0 ) {
                    await tx.chatRoomMember.update({ where: { chatRoomId_userId: { chatRoomId: created.id, userId: m.member.id } }, data: { lastReadMessageId: lastRead } });
                }
            }
        });
        saved++;
        if ( saved % 50 === 0 ) console.log( `  ${saved}/${rooms.length}` );
    }
    console.log( `저장 완료: 채팅방 ${saved}개, 메시지 ${messages.length}건` );
}

main()
    .catch( ( e ) => { console.error( e ); process.exitCode = 1; } )
    .finally( () => prisma.$disconnect() );
