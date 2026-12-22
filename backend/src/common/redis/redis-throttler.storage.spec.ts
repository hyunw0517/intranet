import { Logger } from '@nestjs/common';
import { RedisThrottlerStorage } from './redis-throttler.storage';
import { RedisClient } from './redis.service';

//! Redis 응답 해석과 장애 시 통과. 실제 Redis로 세는 동작은 test/redis-throttle.e2e-spec.ts
describe('RedisThrottlerStorage', () => {
    const LIMIT = 20;
    const evalMock = jest.fn();
    const increment = ( isReady = true ) =>
        new RedisThrottlerStorage( { eval: evalMock, isReady } as unknown as RedisClient ).increment( 'key', 60000, LIMIT, 60000 );

    let warn: jest.SpyInstance;
    beforeEach( () => {
        evalMock.mockReset();
        warn = jest.spyOn( Logger.prototype, 'warn' ).mockImplementation( () => undefined );
    });
    afterEach( () => warn.mockRestore() );

    it('한도까지는 통과, 남은 시간은 초로 올림', async () => {
        evalMock.mockResolvedValue( [ LIMIT, 1500 ] );
        expect( await increment() ).toEqual({ totalHits: LIMIT, timeToExpire: 2, isBlocked: false, timeToBlockExpire: 0 });
    });

    it('한도를 넘으면 차단하고 차단이 끝날 때까지 남은 시간을 준다', async () => {
        evalMock.mockResolvedValue( [ LIMIT + 1, 60000 ] );
        expect( await increment() ).toMatchObject({ isBlocked: true, timeToBlockExpire: 60 });
    });

    it('Redis 오류면 통과시키고 경고를 남긴다', async () => {
        evalMock.mockRejectedValue( new Error( 'OOM' ) );
        expect( await increment() ).toMatchObject({ isBlocked: false });
        expect( warn ).toHaveBeenCalledTimes( 1 );
    });

    it('연결이 끊긴 상태의 오류는 요청마다 남기지 않는다', async () => {
        evalMock.mockRejectedValue( new Error( 'offline' ) );
        expect( await increment( false ) ).toMatchObject({ isBlocked: false });
        expect( warn ).not.toHaveBeenCalled();
    });
});
