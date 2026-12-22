import { ArrayMaxSize, IsArray, IsDate, IsInt, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength, ValidateIf } from "class-validator";
import { StringToDate } from "../decorator/string-to-date.decorator";
import { POPUP_LINK_MESSAGE, POPUP_LINK_REGEX } from "./create-popup.dto";

// 생략(undefined)만 "바꾸지 않음"으로 보고 검사를 건너뛴다.
// PartialType의 @IsOptional은 null도 건너뛰어서, title: null → DB 오류(500), departmentIds: null → 전체 공개가 됐다.
const isProvided = ( _: object, value: unknown ) => value !== undefined;

//* 팝업 수정 DTO - 보낸 필드만 바꾼다 (link만 null = 없음을 허용)
export class UpdatePopupDto {

    /** 제목 (1~100자) */
    @ValidateIf( isProvided )
    @IsString()
    @IsNotEmpty()
    @Length(1, 100)
    title?: string;

    /** 본문 HTML. 보내면 본문 이미지도 본문 기준으로 맞춘다 (빠진 이미지는 삭제) */
    @ValidateIf( isProvided )
    @IsString()
    @IsNotEmpty()
    content?: string;

    /** 자세히 보기 주소 (사이트 안 주소만, 공백 불가). null·빈 문자열 = 없음 */
    @IsString()
    @MaxLength(500)
    @Matches(POPUP_LINK_REGEX, { message: POPUP_LINK_MESSAGE })
    @IsOptional()
    link?: string | null;

    /** 노출 시작 (ISO). 기존 종료와 합쳐 시작 < 종료를 검사한다 */
    @ValidateIf( isProvided )
    @StringToDate()
    @IsDate()
    startAt?: Date;

    /** 노출 종료 (ISO) */
    @ValidateIf( isProvided )
    @StringToDate()
    @IsDate()
    endAt?: Date;

    /** 노출 대상 부서 id (생략 = 유지, 빈 배열 = 전체) */
    @ValidateIf( isProvided )
    @IsArray()
    @IsInt({ each: true })
    @ArrayMaxSize(100)
    departmentIds?: number[];
}
