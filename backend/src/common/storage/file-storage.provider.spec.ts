//! file-storage.provider.ts 단위 테스트
// FILE_STORAGE·S3_BUCKET 값으로 저장소 구현체를 고르고, 설정 실수는 서버 시작 단계에서 잡는다.
// AWS에 접속하지 않는다. S3Client는 만들 때 네트워크를 쓰지 않아 구현체 종류만 확인한다.

import { ConfigService } from '@nestjs/config';
import { FactoryProvider } from '@nestjs/common';
import { FileStorage } from './file-storage';
import { fileStorageProvider, parseStorageType } from './file-storage.provider';
import { LocalFileStorage } from './local-file-storage';
import { S3FileStorage } from './s3-file-storage';

describe('parseStorageType', () => {
    it.each([
        [ '변수 없음', undefined ],
        [ '빈 값', '' ],
        [ '공백', '  ' ],
    ])( '%s → local', ( _label, value ) => {
        expect( parseStorageType( value ) ).toBe( 'local' );
    });

    it('local·s3는 그대로, 앞뒤 공백은 무시한다', () => {
        expect( parseStorageType( 'local' ) ).toBe( 'local' );
        expect( parseStorageType( ' s3 ' ) ).toBe( 's3' );
    });

    // 오타가 조용히 로컬 디스크로 넘어가면 운영에서 파일이 서버에만 쌓인다.
    it.each([ 'S3', 'aws', 'disk' ])( '모르는 값 %s → 오류', ( value ) => {
        expect( () => parseStorageType( value ) ).toThrow( 'FILE_STORAGE' );
    });
});

describe('fileStorageProvider', () => {
    const create = ( env: Record<string, string> ): FileStorage =>
        ( fileStorageProvider as FactoryProvider<FileStorage> ).useFactory( new ConfigService( env ) ) as FileStorage;

    it('FILE_STORAGE가 없으면 LocalFileStorage', () => {
        expect( create( {} ) ).toBeInstanceOf( LocalFileStorage );
    });

    it('s3 + S3_BUCKET이면 S3FileStorage', () => {
        expect( create( { FILE_STORAGE: 's3', S3_BUCKET: 'intranet-files', AWS_REGION: 'ap-northeast-2' } ) ).toBeInstanceOf( S3FileStorage );
    });

    it('s3인데 S3_BUCKET이 없으면 오류', () => {
        expect( () => create( { FILE_STORAGE: 's3' } ) ).toThrow( 'S3_BUCKET' );
    });
});
