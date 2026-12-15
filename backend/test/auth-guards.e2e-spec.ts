//! 토큰 가드 e2e - 잘못된 토큰이 어떻게 처리되는지
// - 보호 라우트: 잘못된 Bearer → 401 (AccessTokenGuard가 동기로 던진 예외도 예외 필터를 거친다)
// - 공개 라우트: 잘못된 Bearer → 막지 않고 비로그인으로 처리
// - 재발급: refresh 쿠키 자리에 access token → 401

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { UserRole } from 'src/generated/prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { createTestUser, loginAs } from './utils/auth';
import { resetDatabase } from './utils/reset-database';

describe('토큰 가드', () => {
    let app: INestApplication<App>;
    let accessToken: string;

    const http = () => request( app.getHttpServer() );

    beforeAll( async () => {
        app = await createTestApp();
        const prisma = app.get( PrismaService );
        await resetDatabase( prisma );

        const user = await createTestUser( prisma, UserRole.USER );
        accessToken = await loginAs( app, user.empNo );
    });

    afterAll( async () => {
        await app.close();
    });

    it('보호 라우트에 잘못된 Bearer 토큰이면 401, 올바른 토큰이면 200', async () => {
        await http().get( '/users/me' ).set( 'Authorization', 'Bearer not-a-jwt' ).expect( 401 );
        await http().get( '/users/me' ).set( 'Authorization', `Bearer ${accessToken}x` ).expect( 401 );
        await http().get( '/users/me' ).set( 'Authorization', `Bearer ${accessToken}` ).expect( 200 );
    });

    it('공개 라우트는 잘못된 Bearer 토큰이 와도 막지 않고 비로그인으로 처리한다', async () => {
        await http().get( '/auth/consent-info' ).set( 'Authorization', 'Bearer not-a-jwt' ).expect( 200 );
    });

    it('재발급 API에 refresh token 대신 access token을 쿠키로 보내면 401', async () => {
        const res = await http().post( '/auth/token/access' ).set( 'Cookie', `refreshToken=${accessToken}` ).expect( 401 );
        expect( ( res.body as { message: string } ).message ).toBe( 'Refresh Token이 아닙니다.' );
    });
});
