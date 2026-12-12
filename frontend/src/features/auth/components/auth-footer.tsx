// 공개 주소로 우연히 들어온 사람이 실제 회사 서비스로 알고 가입하지 않도록 데모임을 알린다.
export function AuthFooter() {
  return (
    <footer className="mt-6 rounded-md bg-background/70 px-3 py-1.5 text-center text-xs text-foreground backdrop-blur-sm">
      © 2026 최현우 · 포트폴리오용 데모 사이트입니다 ·{" "}
      <a
        href="https://github.com/hyunw0517/intranet"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2"
      >
        GitHub
      </a>
    </footer>
  );
}
