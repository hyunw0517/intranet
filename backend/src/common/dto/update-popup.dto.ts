import { PartialType } from '@nestjs/swagger';
import { CreatePopupDto } from "./create-popup.dto";

// 보낸 필드만 바꾼다. (기간은 기존 값과 합친 뒤 시작 < 종료를 검사)
export class UpdatePopupDto extends PartialType(CreatePopupDto) {}
