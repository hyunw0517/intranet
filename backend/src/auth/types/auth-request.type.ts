import type { Request } from 'express';
import type { JwtPayload, TokenType, TokenUserPayload } from './jwt-payload.type';

//* 인증 가드가 채우는 요청 필드
// user는 AccessTokenGuard면 token payload, RefreshTokenGuard·BasicTokenGuard면 DB 회원이다.
// 회원 객체에도 아래 필드가 모두 있어 공통 부분만 타입으로 둔다.
export interface AuthRequest extends Request {
    user?: TokenUserPayload;
    tokenPayload?: JwtPayload;
    tokenType?: TokenType;
    sessionId?: string;
    isRoutePublic?: boolean;
    cookies: Record<string, string | undefined>;
}

//* 가드를 통과한 라우트에서 받는 요청 (가드가 넣은 값이 반드시 있다)
export type GuardedRequest<K extends keyof AuthRequest> = AuthRequest & Required<Pick<AuthRequest, K>>;
