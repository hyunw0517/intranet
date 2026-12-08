import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Readable } from "stream";
import { FileStorage } from "./file-storage";

//* S3 저장소 (운영)
// 인증 키는 env에 두지 않는다. SDK 기본 인증 순서를 따라 EC2에서는 인스턴스 IAM 역할을 쓴다.
// 리전은 SDK가 AWS_REGION을 직접 읽는다.
export class S3FileStorage extends FileStorage {

    private readonly client = new S3Client({});

    constructor( private readonly bucket: string ) {
        super();
    }

    async save( key: string, body: Buffer, mimeType: string ): Promise<void> {
        await this.client.send( new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: mimeType }) );
    }

    // 받은 스트림은 끝까지 읽거나 destroy해야 S3 연결이 풀린다. (다운로드 중단은 StreamCleanupInterceptor가 처리)
    async openStream( key: string ): Promise<Readable | null> {
        try {
            const { Body } = await this.client.send( new GetObjectCommand({ Bucket: this.bucket, Key: key }) );
            return Body instanceof Readable ? Body : null;
        } catch ( e ) {
            if ( e instanceof NoSuchKey ) return null;
            throw e;
        }
    }

    // S3는 없는 key를 지워도 성공으로 응답한다.
    async remove( key: string ): Promise<void> {
        await this.client.send( new DeleteObjectCommand({ Bucket: this.bucket, Key: key }) );
    }
}
