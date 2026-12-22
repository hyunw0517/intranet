//! access token 즉시 차단 (tokenVersion을 Redis에서 비교, features.md)
// - REDIS_URL이 있으면 tokenVersion이 올라간 순간부터 옛 access token은 401
// - Redis 장애 시에도 DB로 확인해 차단한다
// - REDIS_URL이 없으면 확인하지 않는다 (다음 재발급 때 반영)

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { RedisService } from 'src/common/redis/redis.service';
import { AdminPermission, UserRole, UserStatus } from 'src/generated/prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { TokenVersionsService } from 'src/users/token-versions.service';
import { createTestApp } from './utils/app';
import { createTestUser, loginAs, TEST_PASSWORD } from './utils/auth';
import { clearRedis, describeWithRedis, REDIS_TEST_URL, UNREACHABLE_REDIS_URL, waitRedisReady } from './utils/redis';
import { resetDatabase } from './utils/reset-database';

const TIMEOUT = 30000;

describe('access token 즉시 차단', () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let superToken: string;
    const originalUrl = process.env.REDIS_URL;

    const http = () => request( app.getHttpServer() );
    const auth = ( token: string ) => ({ Authorization: `Bearer ${token}` });
    const me = ( token: string ) => http().get( '/users/me' ).set( auth( token ) );

    const startApp = async ( redisUrl: string ) => {
        process.env.REDIS_URL = redisUrl;
        app = await createTestApp();
        prisma = app.get( PrismaService );
        await resetDatabase( prisma );
        superToken = await loginAs( app, ( await createTestUser( prisma, UserRole.SUPER_ADMIN ) ).empNo );
    };
    const login = async ( role: UserRole = UserRole.USER, permissions?: AdminPermission[] ) => {
        const user = await createTestUser( prisma, role, permissions );
        const token = await loginAs( app, user.empNo );
        await me( token ).expect( 200 ); // Redis에 지금 버전이 저장된 상태에서 시작한다
        return { ...user, token };
    };

    afterAll( () => {
        if ( originalUrl === undefined ) delete process.env.REDIS_URL;
        else process.env.REDIS_URL = originalUrl;
    });

    describeWithRedis('Redis 정상', () => {
        beforeAll( async () => {
            await clearRedis();
            await startApp( REDIS_TEST_URL! );
            await waitRedisReady( app );
        }, TIMEOUT );
        afterAll( () => app.close() );

        it('모든 기기 로그아웃: 다른 기기는 바로 401, 지금 기기는 새 토큰으로 계속 쓴다', async () => {
            const user = await login();
            const other = await loginAs( app, user.empNo );

            const res = await http().post( '/auth/logout/all' ).set( auth( user.token ) ).expect( 201 );

            await me( other ).expect( 401 );
            await me( ( res.body as { accessToken: string } ).accessToken ).expect( 200 );
        }, TIMEOUT );

        it('비밀번호 변경: 옛 토큰은 바로 401, 새 토큰은 200', async () => {
            const user = await login();

            const res = await http().patch( '/auth/change/pw' ).set( auth( user.token ) )
                .send({ currentPassword: TEST_PASSWORD, newPassword: 'Changed1234!' }).expect( 200 );

            await me( user.token ).expect( 401 );
            await me( ( res.body as { accessToken: string } ).accessToken ).expect( 200 );
        }, TIMEOUT );

        it.each( [
            [ '비밀번호 초기화', ( id: number ) => http().patch( `/auth/reset/pw/${id}` ) ],
            [ '퇴사 처리', ( id: number ) => http().patch( `/users/${id}/status` ).send({ status: UserStatus.RESIGNED }) ],
            [ '회원 삭제', ( id: number ) => http().delete( `/users/${id}` ) ],
        ] )('관리자 %s: 대상 회원의 토큰이 바로 401', async ( _name, act ) => {
            const user = await login();
            await act( user.id ).set( auth( superToken ) ).expect( 200 );
            await me( user.token ).expect( 401 );
        }, TIMEOUT );

        it('본인 탈퇴: 토큰이 바로 401', async () => {
            const user = await login();
            await http().delete( '/users/me' ).set( auth( user.token ) ).send({ password: TEST_PASSWORD }).expect( 200 );
            await me( user.token ).expect( 401 );
        }, TIMEOUT );

        it('관리자 기능 회수는 바로 401, 권한이 늘어난 것은 로그아웃시키지 않는다', async () => {
            const admin = await login( UserRole.ADMIN, [ AdminPermission.USERS ] );
            const setPermissions = ( adminPermissions: AdminPermission[] ) =>
                http().patch( `/users/${admin.id}/role` ).set( auth( superToken ) ).send({ role: 'ADMIN', adminPermissions }).expect( 200 );

            await setPermissions( [ AdminPermission.USERS, AdminPermission.BOARDS ] );
            await me( admin.token ).expect( 200 );

            await setPermissions( [ AdminPermission.BOARDS ] );
            await me( admin.token ).expect( 401 );
        }, TIMEOUT );

        it('재직으로 되돌리는 것은 tokenVersion을 올리지 않는다', async () => {
            const user = await login();
            await http().patch( `/users/${user.id}/status` ).set( auth( superToken ) ).send({ status: UserStatus.ACTIVE }).expect( 200 );
            await me( user.token ).expect( 200 );
        }, TIMEOUT );

        it('늦게 끝난 옛 버전 저장이 새 버전을 덮지 않고, DB가 되돌아가 Redis 값이 더 커도 DB를 기준으로 판단한다', async () => {
            const user = await createTestUser( prisma );
            const versions = app.get( TokenVersionsService, { strict: false } );
            const { client } = app.get( RedisService, { strict: false } );
            const setDbVersion = ( tokenVersion: number ) => prisma.users.update({ where: { id: user.id }, data: { tokenVersion } });

            await setDbVersion( 5 );
            await versions.sync( [ user.id ] );
            await setDbVersion( 3 );
            await versions.sync( [ user.id ] );
            expect( await client!.get( `token-version:${user.id}` ) ).toBe( '5' );

            expect( await versions.isCurrent( user.id, 3 ) ).toBe( true );
            expect( await versions.isCurrent( user.id, 2 ) ).toBe( false );
        }, TIMEOUT );
    });

    it('Redis에 연결할 수 없으면 DB로 확인해 바로 막는다', async () => {
        await startApp( UNREACHABLE_REDIS_URL );
        try {
            const user = await login();
            await http().patch( `/users/${user.id}/status` ).set( auth( superToken ) ).send({ status: UserStatus.RESIGNED }).expect( 200 );
            await me( user.token ).expect( 401 );
        } finally {
            await app.close();
        }
    }, TIMEOUT );

    it('REDIS_URL이 없으면 access는 만료까지 유효하다', async () => {
        await startApp( '' );
        try {
            const user = await login();
            await http().patch( `/users/${user.id}/status` ).set( auth( superToken ) ).send({ status: UserStatus.RESIGNED }).expect( 200 );
            await me( user.token ).expect( 200 );
        } finally {
            await app.close();
        }
    }, TIMEOUT );
});
