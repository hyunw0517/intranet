import { OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { PagePaginationDto } from 'src/common/dto/page-pagination.dto';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

//* 통합검색 (제목·본문·작성자 중 하나라도 부분 일치)
export class PostSearchQueryDto {

    /**
     * 검색어 (앞뒤 공백 제외 2~50자)
     * @example "회의"
     */
    @Transform( trim )
    @IsString()
    @Length( 2, 50 )
    q: string;
}

//* 통합검색 [더보기]: 게시판 하나의 결과 페이지
// 최신순 고정이라 정렬 방향(order)은 받지 않는다.
export class PostSearchPageQueryDto extends OmitType( PagePaginationDto, [ 'order' ] as const ) {

    /**
     * 검색어 (앞뒤 공백 제외 2~50자)
     * @example "회의"
     */
    @Transform( trim )
    @IsString()
    @Length( 2, 50 )
    q: string;
}
