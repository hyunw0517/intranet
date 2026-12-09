//! stream-cleanup.interceptor.ts 단위 테스트
// 응답 연결이 닫히면(다운로드 취소 포함) StreamableFile의 스트림이 destroy되는지 본다.
// 응답 객체는 'close' 이벤트만 쓰므로 EventEmitter로 대신한다.

import { CallHandler, ExecutionContext, StreamableFile } from '@nestjs/common';
import { EventEmitter } from 'events';
import { firstValueFrom, of } from 'rxjs';
import { Readable } from 'stream';
import { StreamCleanupInterceptor } from './stream-cleanup.interceptor';

const httpContext = ( response: EventEmitter ) => ({
    getType: () => 'http',
    switchToHttp: () => ({ getResponse: () => response }),
}) as unknown as ExecutionContext;

const handler = ( body: unknown ): CallHandler => ({ handle: () => of( body ) });

describe('StreamCleanupInterceptor', () => {
    const interceptor = new StreamCleanupInterceptor();

    it('응답이 닫히면 아직 읽는 중인 스트림을 닫는다', async () => {
        const response = new EventEmitter();
        const stream = new Readable({ read() {} }); // 끝나지 않는 스트림 = 다운로드 도중

        await firstValueFrom( interceptor.intercept( httpContext( response ), handler( new StreamableFile( stream ) ) ) );
        expect( stream.destroyed ).toBe( false );

        response.emit( 'close' );
        expect( stream.destroyed ).toBe( true );
    });

    it('파일을 반환하기 전에 연결이 이미 끊겼으면 스트림을 바로 닫는다', async () => {
        const response = Object.assign( new EventEmitter(), { destroyed: true } );
        const stream = new Readable({ read() {} });

        await firstValueFrom( interceptor.intercept( httpContext( response ), handler( new StreamableFile( stream ) ) ) );
        expect( stream.destroyed ).toBe( true );
    });

    it('파일이 아닌 응답은 그대로 통과시킨다', async () => {
        const response = new EventEmitter();
        const body = { ok: true };

        await expect( firstValueFrom( interceptor.intercept( httpContext( response ), handler( body ) ) ) ).resolves.toBe( body );
        expect( response.listenerCount( 'close' ) ).toBe( 0 );
    });
});
