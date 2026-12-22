import { ArrayMaxSize, IsArray, IsDate, IsInt, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength } from "class-validator";
import { StringToDate } from "../decorator/string-to-date.decorator";

//* 팝업 입력 기준 DTO (Update는 이 클래스에서 파생)
export class CreatePopupDto {

    /** 제목 (1~100자) */
    @IsString()
    @IsNotEmpty()
    @Length(1, 100)
    title: string;

    /** 본문 HTML (에디터 Tiptap). 서버가 허용 태그만 남기고, 쓸 수 없는 이미지는 지운다. 정제 후 글자도 이미지도 없으면 400 */
    @IsString()
    @IsNotEmpty()
    content: string;

    /** 자세히 보기 주소 (사이트 안 주소만: /로 시작, //로 시작 불가, 500자 이하). null·빈 문자열 = 없음 */
    @IsString()
    @MaxLength(500)
    // 빈 문자열은 "없음"으로 받는다. 외부 주소(https://, //host)는 받지 않는다.
    @Matches(/^(|\/(?![/\\]).*)$/, { message: 'link는 /로 시작하는 사이트 안 주소만 입력할 수 있습니다.' })
    @IsOptional()
    link?: string | null;

    /** 노출 시작 (ISO, 포함) */
    @StringToDate()
    @IsDate()
    startAt: Date;

    /** 노출 종료 (ISO, 제외). 시작보다 늦어야 한다 */
    @StringToDate()
    @IsDate()
    endAt: Date;

    /** 노출 대상 부서 id (비우면 전체, 고른 부서의 하위 부서도 포함). 수정에서 생략하면 기존 대상 유지 */
    @IsArray()
    @IsInt({ each: true })
    @ArrayMaxSize(100)
    @IsOptional()
    departmentIds?: number[];
}
