import { INestApplication } from '@nestjs/common';
import { createClient } from 'redis';
import { RedisService } from 'src/common/redis/redis.service';

//* 실제 Redis가 필요한 e2e용. REDIS_TEST_URL이 있을 때만 돈다(CI는 항상). 로컬에서 돌리는 방법은 docs/backend/testing.md
// 앱이 쓰는 키를 지우므로 시험용 Redis만 넣는다.
export const REDIS_TEST_URL = process.env.REDIS_TEST_URL;
export const UNREACHABLE_REDIS_URL = 'redis://127.0.0.1:1';
export const describeWithRedis = REDIS_TEST_URL ? describe : describe.skip;

export const sleep = ( ms: number ) => new Promise( ( resolve ) => setTimeout( resolve, ms ) );

export async function waitRedisReady( app: INestApplication ) {
    const { client } = app.get( RedisService, { strict: false } );
    for ( let i = 0; i < 50 && !client?.isReady; i++ ) await sleep( 100 );
    expect( client?.isReady ).toBe( true );
}

export async function clearRedis() {
    const redis = createClient({ url: REDIS_TEST_URL });
    await redis.connect();
    for ( const pattern of [ 'throttle:*', 'token-version:*' ] ) {
        const keys = await redis.keys( pattern );
        if ( keys.length > 0 ) await redis.del( keys );
    }
    redis.destroy();
}
