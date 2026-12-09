import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from "@nestjs/common";
import type { Response } from "express";
import { Observable, tap } from "rxjs";

//! 파일 응답이 끝나기 전에 연결이 끊기면 저장소 스트림을 닫는다 (AppModule의 APP_INTERCEPTOR로 등록)
// Nest는 StreamableFile을 pipe만 해서, 다운로드를 중간에 취소하면 읽던 스트림이 열린 채 남는다.
// S3 스트림은 S3 연결을 붙잡고 있어 쌓이면 SDK 연결 풀이 차서 이후 다운로드가 멈춘다.
// 정상으로 끝난 스트림은 이미 닫혀 있어 destroy가 아무 일도 하지 않는다.
@Injectable()
export class StreamCleanupInterceptor implements NestInterceptor {

    intercept( context: ExecutionContext, next: CallHandler ): Observable<unknown> {
        if ( context.getType() !== 'http' ) return next.handle();

        const response = context.switchToHttp().getResponse<Response>();
        return next.handle().pipe(
            tap( ( body ) => {
                if ( !( body instanceof StreamableFile ) ) return;
                const stream = body.getStream();
                // 권한 확인·저장소 요청 중에 이미 끊겼으면 'close'가 지나간 뒤라 예약이 실행되지 않는다.
                if ( response.destroyed ) {
                    stream.destroy();
                    return;
                }
                response.once( 'close', () => stream.destroy() );
            }),
        );
    }
}
