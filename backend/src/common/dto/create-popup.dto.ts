import { ArrayMaxSize, IsArray, IsDate, IsInt, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength } from "class-validator";
import { StringToDate } from "../decorator/string-to-date.decorator";

//* 팝업 link 규칙: 빈 문자열(= 없음) 또는 /로 시작하는 사이트 안 주소
// - //host, /\host: 브라우저가 외부 주소로 해석한다
// - 공백·제어 문자: 브라우저가 URL에서 탭·줄바꿈을 지워 "/\t/evil.com"이 //evil.com이 된다
export const POPUP_LINK_REGEX = /^(|\/(?![/\\])[^\s\p{Cc}]*)$/u;
export const POPUP_LINK_MESSAGE = 'link는 /로 시작하는 사이트 안 주소만 입력할 수 있습니다. (공백 불가)';

//* 팝업 생성 DTO (수정은 UpdatePopupDto - null을 막으려고 따로 선언)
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

    /** 자세히 보기 주소 (사이트 안 주소만: /로 시작, //·/\로 시작 불가, 공백 불가, 500자 이하). null·빈 문자열 = 없음 */
    @IsString()
    @MaxLength(500)
    @Matches(POPUP_LINK_REGEX, { message: POPUP_LINK_MESSAGE })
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
