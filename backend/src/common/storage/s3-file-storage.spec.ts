//! s3-file-storage.ts 단위 테스트
// AWS에 접속하지 않는다. S3Client.send를 가짜로 바꿔 응답·오류별 동작만 본다.
// 없는 key가 NoSuchKey(404)로 오려면 IAM 정책에 s3:ListBucket이 있어야 한다. 없으면 S3는 AccessDenied(403)를 준다.

import { NoSuchKey, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { Readable } from 'stream';
import { S3FileStorage } from './s3-file-storage';

describe('S3FileStorage.openStream', () => {
    const storage = new S3FileStorage( 'intranet-files' );
    const send = jest.spyOn( S3Client.prototype, 'send' );

    afterAll( () => send.mockRestore() );

    it('객체가 있으면 Body 스트림을 돌려준다', async () => {
        const body = Readable.from([ 'data' ]);
        send.mockResolvedValueOnce( { Body: body } as never );
        await expect( storage.openStream( 'images/2026/12/a.png' ) ).resolves.toBe( body );
    });

    it('NoSuchKey면 null (호출한 쪽이 404)', async () => {
        send.mockRejectedValueOnce( new NoSuchKey({ message: 'missing', $metadata: {} }) as never );
        await expect( storage.openStream( 'images/2026/12/none.png' ) ).resolves.toBeNull();
    });

    // 권한 설정 실수(ListBucket 누락 등)를 404로 숨기지 않는다.
    it('그 밖의 오류(AccessDenied 등)는 그대로 던진다', async () => {
        const denied = new S3ServiceException({ name: 'AccessDenied', $fault: 'client', message: 'denied', $metadata: { httpStatusCode: 403 } });
        send.mockRejectedValueOnce( denied as never );
        await expect( storage.openStream( 'images/2026/12/none.png' ) ).rejects.toBe( denied );
    });
});
