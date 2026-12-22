import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AUTH_THROTTLE_LIMIT, AUTH_THROTTLE_TTL_MS } from './auth/const/login-lock.const';
import { RedisModule } from './common/redis/redis.module';
import { RedisService } from './common/redis/redis.service';
import { RedisThrottlerStorage } from './common/redis/redis-throttler.storage';
import { RequestContextMiddleware } from './common/context/request-context';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { AccessTokenGuard } from './auth/guard/bearer-token.guard';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core/constants';
import { AllExceptionsFilter } from './common/filter/all-exceptions.filter';
import { StreamCleanupInterceptor } from './common/interceptor/stream-cleanup.interceptor';
import { RolesGuard } from './auth/guard/roles.guard';
import { OrganizationModule } from './organization/organization.module';
import { BoardsModule } from './boards/boards.module';
import { addonModule } from './config/addons.config';
import { ReservationsModule } from './reservations/reservations.module';
import { ApprovalsModule } from './approvals/approvals.module';
import { LeavesModule } from './approvals/leaves/leaves.module';
import { ChatsModule } from './chats/chats.module';
import { ProjectsModule } from './projects/projects.module';
import { ProjectsApprovalModule } from './projects/projects-approval.module';

@Module({
  imports: [
    ConfigModule.forRoot({ 
      envFilePath: '.env', 
      isGlobal: true
    }),
    ScheduleModule.forRoot(), // @Cron 배치 (알림 보관 기간 정리, 없는 사번 로그인 실패 기록 정리, 휴가 옵션의 연차 재계산)
    // IP당 요청 수 제한 - 전역 가드로 걸지 않고 로그인·가입 라우트에만 @UseGuards(ThrottlerGuard)로 적용한다.
    // 카운터는 REDIS_URL이 있으면 Redis, 없으면 서버 메모리(storage 생략 시 기본값)에 둔다.
    ThrottlerModule.forRootAsync({
      imports: [ RedisModule ],
      inject: [ RedisService ],
      useFactory: ( { client }: RedisService ) => ({
        throttlers: [ { ttl: AUTH_THROTTLE_TTL_MS, limit: AUTH_THROTTLE_LIMIT } ],
        errorMessage: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
        storage: client ? new RedisThrottlerStorage( client ) : undefined,
      }),
    }),
    PrismaModule, 
    CommonModule, 
    UsersModule, 
    AuthModule, 
    OrganizationModule, 
    BoardsModule, 
    // 애드온: backend/.env의 ADDONS에 있는 것만 등록된다. (src/config/addons.config.ts, AGENTS.md)
    addonModule( 'reservations', ReservationsModule ), // 시설 예약
    addonModule( 'approvals', ApprovalsModule ),       // 전자결재
    addonModule( 'leaves', LeavesModule ),             // 휴가 (결재의 옵션)
    addonModule( 'chats', ChatsModule ),               // 채팅
    addonModule( 'projects', ProjectsModule ),         // 과제 관리
    addonModule( [ 'projects', 'approvals' ], ProjectsApprovalModule ), // 과제 관리 ↔ 결재 연결 (둘 다 켜졌을 때만, 견적서 결재)
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: AccessTokenGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_FILTER, // 전역 예외 필터: 5xx를 요청 정보(메서드·경로·작업자)와 스택과 함께 기록
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_INTERCEPTOR, // 파일 다운로드가 중간에 끊기면 저장소 스트림(S3 연결)을 닫는다
      useClass: StreamCleanupInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  // 요청 컨텍스트(AsyncLocalStorage): 감사 로그가 작업자·IP·User-Agent를 서비스 인자 없이 읽도록 모든 요청에 적용
  configure( consumer: MiddlewareConsumer ) {
    consumer.apply( RequestContextMiddleware ).forRoutes( '*' );
  }
}
