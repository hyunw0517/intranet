// 공개 데모 사이트의 체험 계정 (README "데모" 표와 같은 계정). 비밀번호 규칙은 seed와 같은 `[사번]!@#$`.
// 로그인 페이지(서버)에서만 import 한다. DEMO_MODE일 때만 props로 넘겨, 데모가 아닌 배포의 브라우저 번들에는 들어가지 않게 한다.
export interface DemoAccount {
  empNo: string;
  password: string;
  title: string; // 소속 · 직급
  scope: string; // 쓸 수 있는 관리 기능
}

const accounts: Omit<DemoAccount, "password">[] = [
  { empNo: "202611002", title: "대표이사", scope: "모든 관리 기능" },
  { empNo: "202611006", title: "경영지원본부장", scope: "회원 · 조직 · 연차 관리" },
  { empNo: "202611013", title: "총무팀장", scope: "게시판 · 시설 · 예약 관리" },
  { empNo: "202611018", title: "사업기획팀장", scope: "과제 관리" },
  { empNo: "202611054", title: "영업팀 과장", scope: "일반 사용자" },
  { empNo: "202611053", title: "인사팀 대리", scope: "일반 사용자" },
  { empNo: "202611070", title: "개발1팀 주임", scope: "일반 사용자 · 프로젝트 참여" },
];

export const demoAccounts: DemoAccount[] = accounts.map((a) => ({ ...a, password: `${a.empNo}!@#$` }));
