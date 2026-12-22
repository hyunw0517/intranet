import { Logger } from "@nestjs/common";
import { ThrottlerStorage } from "@nestjs/throttler";
import { RedisClient } from "./redis.service";

type ThrottlerRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

// 횟수 증가와 만료 설정을 한 번에 실행한다. 따로 보내면 그 사이 서버가 죽었을 때 만료 없는 키가 남아 계속 차단된다.
// - 첫 요청: ttl 동안 센다
// - 한도를 처음 넘은 요청: 그때부터 blockDuration 동안 차단. 차단 중의 요청은 시간을 늘리지 않는다
const INCREMENT_SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
    redis.call('PEXPIRE', KEYS[1], ARGV[1])
elseif hits == tonumber(ARGV[2]) + 1 then
    redis.call('PEXPIRE', KEYS[1], ARGV[3])
end
return { hits, redis.call('PTTL', KEYS[1]) }
`;

//* 요청 수 제한 카운터를 Redis에 둔다 (백엔드를 재시작해도 유지, 여러 대면 함께 센다)
// Redis 오류면 통과시킨다. Redis 장애로 전 직원이 로그인하지 못하는 일을 막고, 비밀번호 추측은 DB 기준 계정 잠금이 막는다.
export class RedisThrottlerStorage implements ThrottlerStorage {
    private readonly logger = new Logger( RedisThrottlerStorage.name );

    constructor( private readonly client: RedisClient ) {}

    async increment( key: string, ttl: number, limit: number, blockDuration: number ): Promise<ThrottlerRecord> {
        try {
            const [ hits, ttlMs ] = await this.client.eval( INCREMENT_SCRIPT, {
                keys: [ `throttle:${key}` ],
                arguments: [ String( ttl ), String( limit ), String( blockDuration ) ],
            }) as [ number, number ];

            const isBlocked = hits > limit;
            const seconds = Math.ceil( ttlMs / 1000 );
            return { totalHits: hits, timeToExpire: seconds, isBlocked, timeToBlockExpire: isBlocked ? seconds : 0 };
        } catch ( error ) {
            // 연결이 끊긴 것은 RedisService가 이미 남겼다
            if ( this.client.isReady ) {
                this.logger.warn( `요청 수 제한을 확인하지 못해 통과시킴: ${( error as Error ).message}` );
            }
            return { totalHits: 0, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 };
        }
    }
}
