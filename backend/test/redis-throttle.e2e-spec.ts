//! 요청 수 제한 카운터를 Redis에 둘 때 (REDIS_URL이 있을 때의 동작)
// 실제 Redis가 필요해 REDIS_TEST_URL이 있을 때만 돈다(CI는 항상). 로컬에서 돌리는 방법은 docs/backend/testing.md
// REDIS_TEST_URL의 throttle:* 키를 지우므로 시험용 Redis만 넣는다.

import { INestApplication } from '@nestjs/common';
import { createClient } from 'redis';
import request from 'supertest';
import { App } from 'supertest/types';
import { AUTH_THROTTLE_LIMIT } from 'src/auth/const/login-lock.const';
import { RedisService } from 'src/common/redis/redis.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetDatabase } from './utils/reset-database';

const REDIS_TEST_URL = process.env.REDIS_TEST_URL;
const UNREACHABLE_URL = 'redis://127.0.0.1:1';

( REDIS_TEST_URL ? describe : describe.skip )('요청 수 제한 카운터 (Redis)', () => {
    const apps: INestApplication<App>[] = [];
    const originalUrl = process.env.REDIS_URL;

    const startApp = async ( url: string ) => {
        process.env.REDIS_URL = url;
        const app: INestApplication<App> = await createTestApp();
        apps.push( app );
        return app;
    };
    const waitReady = async ( app: INestApplication<App> ) => {
        const { client } = app.get( RedisService, { strict: false } );
        for ( let i = 0; i < 50 && !client?.isReady; i++ ) await new Promise( ( resolve ) => setTimeout( resolve, 100 ) );
        expect( client?.isReady ).toBe( true );
    };
    const clearCounters = async () => {
        const redis = createClient({ url: REDIS_TEST_URL });
        await redis.connect();
        const keys = await redis.keys( 'throttle:*' );
        if ( keys.length > 0 ) await redis.del( keys );
        redis.destroy();
    };
    const login = ( app: INestApplication<App>, empNo: string ) => request( app.getHttpServer() )
        .post( '/auth/login/emp' )
        .set( 'Authorization', `Basic ${Buffer.from( `${empNo}:Wrong1234!` ).toString( 'base64' )}` );

    beforeEach( clearCounters );

    afterEach( async () => {
        await Promise.all( apps.splice( 0 ).map( ( app ) => app.close() ) );
        if ( originalUrl === undefined ) delete process.env.REDIS_URL;
        else process.env.REDIS_URL = originalUrl;
    });

    it('서버 두 대가 횟수를 함께 세고, 새로 뜬 서버에서도 차단이 이어진다', async () => {
        const a = await startApp( REDIS_TEST_URL! );
        const b = await startApp( REDIS_TEST_URL! );
        await Promise.all( [ waitReady( a ), waitReady( b ) ] );
        await resetDatabase( a.get( PrismaService ) );

        for ( let i = 1; i <= AUTH_THROTTLE_LIMIT; i++ ) {
            await login( i % 2 ? a : b, `NOBODY${i}` ).expect( 401 );
        }
        await login( a, 'NOBODY' ).expect( 429 );
        const blocked = await login( b, 'NOBODY' ).expect( 429 );
        expect( Number( blocked.headers['retry-after'] ) ).toBeGreaterThan( 0 );

        const restarted = await startApp( REDIS_TEST_URL! );
        await waitReady( restarted );
        await login( restarted, 'NOBODY' ).expect( 429 );
    }, 60000 );

    it('Redis에 연결할 수 없어도 서버가 시작되고, 한도를 넘는 요청도 로그인 처리까지 간다', async () => {
        const app = await startApp( UNREACHABLE_URL );
        await resetDatabase( app.get( PrismaService ) );

        for ( let i = 1; i <= AUTH_THROTTLE_LIMIT + 1; i++ ) {
            await login( app, `NOBODY${i}` ).expect( 401 );
        }
    }, 60000 );
});
