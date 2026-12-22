import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createClient } from "redis";

const COMMAND_TIMEOUT_MS = 500;
const CONNECT_TIMEOUT_MS = 2000;
const MAX_RECONNECT_DELAY_MS = 5000;

// - disableOfflineQueue: 끊긴 동안의 명령을 쌓아 두지 않고 바로 실패시킨다 (요청이 Redis 복구를 기다리지 않게)
// - rejectInFlight: 연결은 살아 있는데 응답이 없을 때도 timeout을 적용한다
function createRedisClient( url: string ) {
    return createClient({
        url,
        disableOfflineQueue: true,
        commandOptions: { timeout: COMMAND_TIMEOUT_MS, rejectInFlight: true },
        socket: {
            connectTimeout: CONNECT_TIMEOUT_MS,
            reconnectStrategy: ( retries ) => Math.min( ( retries + 1 ) * 200, MAX_RECONNECT_DELAY_MS ),
        },
    });
}

export type RedisClient = ReturnType<typeof createRedisClient>;

//* Redis 연결 하나를 앱 전체가 함께 쓴다.
// - REDIS_URL이 없으면 client가 null이다. 쓰는 쪽이 Redis 없이 동작할 방법을 정한다.
// - Redis가 꺼져 있어도 서버는 시작하고, 뒤에서 계속 재연결한다.
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger( RedisService.name );
    readonly client: RedisClient | null;
    private failing = false;

    constructor( config: ConfigService ) {
        const url = config.get<string>( 'REDIS_URL' )?.trim();
        this.client = url ? createRedisClient( url ) : null;

        // error 리스너가 없으면 연결 오류가 프로세스를 종료시킨다. 재시도마다 오류가 나므로 끊길 때 한 번만 남긴다
        this.client?.on( 'error', ( error: Error ) => {
            if ( this.failing ) return;
            this.failing = true;
            this.logger.error( `Redis 연결 오류, 재연결 시도 중: ${error.message}` );
        });
        this.client?.on( 'ready', () => {
            this.failing = false;
            this.logger.log( 'Redis 연결됨' );
        });
    }

    onModuleInit() {
        if ( !this.client ) {
            this.logger.log( 'REDIS_URL 없음: Redis를 쓰지 않고 서버 메모리로 동작' );
            return;
        }
        // 연결될 때까지 끝나지 않으므로 기다리지 않는다. 연결 중에 종료하면 reject된다
        this.client.connect().catch( ( error: Error ) => this.logger.warn( `Redis 연결 중단: ${error.message}` ) );
    }

    onModuleDestroy() {
        if ( this.client?.isOpen ) this.client.destroy();
    }
}
