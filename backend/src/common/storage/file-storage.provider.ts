import { Provider } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FileStorage } from "./file-storage";
import { LocalFileStorage } from "./local-file-storage";
import { S3FileStorage } from "./s3-file-storage";

const STORAGE_TYPES = [ 'local', 's3' ] as const;
type StorageType = typeof STORAGE_TYPES[number];

//* FILE_STORAGE 값 해석 (비우면 local, 모르는 값은 시작 단계 오류 - 오타로 로컬 디스크에 쓰는 일을 막는다)
export function parseStorageType( value: string | undefined ): StorageType {
    const type = ( value ?? '' ).trim() || 'local';
    if ( !( STORAGE_TYPES as readonly string[] ).includes( type ) ) {
        throw new Error( `FILE_STORAGE 값이 올바르지 않습니다: ${type} (사용 가능: ${STORAGE_TYPES.join( ', ' )})` );
    }
    return type as StorageType;
}

//* 파일 저장소 구현체 선택 (.env의 FILE_STORAGE)
export const fileStorageProvider: Provider = {
    provide: FileStorage,
    inject: [ ConfigService ],
    useFactory: ( config: ConfigService ): FileStorage => {
        if ( parseStorageType( config.get<string>('FILE_STORAGE') ) === 'local' ) {
            return new LocalFileStorage( config );
        }

        const bucket = config.get<string>('S3_BUCKET')?.trim();
        if ( !bucket ) {
            throw new Error('FILE_STORAGE=s3에는 S3_BUCKET이 필요합니다.');
        }
        return new S3FileStorage( bucket );
    },
};
