import { Injectable, Logger } from "@nestjs/common";
import { ACCESS_TOKEN_EXPIRES_IN } from "src/auth/const/token-const";
import { RedisService } from "src/common/redis/redis.service";
import { PrismaService } from "src/prisma/prisma.service";

// 더 큰 값일 때만 쓴다. 조회하던 요청이 옛 값을 늦게 저장해 방금 올라간 버전을 덮는 일을 막는다.
const RAISE_SCRIPT = `
local current = tonumber(redis.call('GET', KEYS[1]))
if not current or current < tonumber(ARGV[1]) then
    redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
end
`;

// 쓰기에 실패해 옛 값이 남아도, access token 유효시간보다 오래 영향을 주지 않는다
const CACHE_SECONDS = ACCESS_TOKEN_EXPIRES_IN;

const cacheKey = ( userId: number ) => `token-version:${userId}`;

/**
 * *[access token 즉시 차단] 회원별 tokenVersion을 Redis에 두고 access 검증 때 비교한다.
 *
 * - 원본은 DB의 Users.tokenVersion이다. Redis 값과 토큰이 같을 때만 바로 통과시키고, 나머지는 DB로 확인한다.
 *   DB가 백업으로 되돌아가 Redis 값이 더 커져도 정상 사용자가 막히지 않는다.
 * - Redis 장애 시에도 DB로 확인해 차단을 유지한다.
 * - REDIS_URL이 없으면 확인하지 않는다. 변경은 다음 재발급 때 반영된다.
 */
@Injectable()
export class TokenVersionsService {
    private readonly logger = new Logger( TokenVersionsService.name );

    constructor(
        private readonly redis: RedisService,
        private readonly prisma: PrismaService,
    ){}

    //* 토큰의 버전이 지금도 유효한지
    async isCurrent( userId: number, version: number ): Promise<boolean> {
        const { client } = this.redis;
        if ( !client ) return true;

        let redisOk = true;
        try {
            if ( await client.get( cacheKey( userId ) ) === String( version ) ) return true;
        } catch {
            redisOk = false; // 연결 오류는 RedisService가 남긴다. 아래에서 DB로 확인한다
        }

        const user = await this.prisma.users.findUnique({ where: { id: userId }, select: { tokenVersion: true } });
        if ( !user ) return false;

        // 읽기가 실패했으면 쓰지 않는다. 응답 없는 Redis를 한 번 더 기다리지 않기 위해서다
        if ( redisOk ) await this.raise( userId, user.tokenVersion ).catch( () => undefined );
        return user.tokenVersion === version;
    }

    //* tokenVersion을 올린 뒤 Redis에 반영한다. 반드시 커밋 후에 부른다.
    // DB는 이미 바뀌었으므로 실패해도 오류를 던지지 않는다. 최악의 경우 access 만료까지 늦게 반영된다.
    async sync( userIds: number[] ): Promise<void> {
        if ( !this.redis.client || userIds.length === 0 ) return;

        try {
            const users = await this.prisma.users.findMany({
                where: { id: { in: userIds } },
                select: { id: true, tokenVersion: true },
            });
            await Promise.all( users.map( ( user ) => this.raise( user.id, user.tokenVersion ) ) );
        } catch ( error ) {
            this.logger.error( `tokenVersion을 Redis에 반영하지 못함 (회원 ${userIds.join( ', ' )}): ${( error as Error ).message}` );
        }
    }

    private async raise( userId: number, version: number ): Promise<void> {
        await this.redis.client?.eval( RAISE_SCRIPT, {
            keys: [ cacheKey( userId ) ],
            arguments: [ String( version ), String( CACHE_SECONDS ) ],
        });
    }
}
