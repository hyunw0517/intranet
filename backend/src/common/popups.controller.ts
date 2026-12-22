import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from "src/auth/decorator/roles.decorator";
import { RequireAdmin } from "src/auth/decorator/require-admin.decorator";
import { User } from "src/auth/decorator/user.decorator";
import { AdminPermission, UserRole } from "src/generated/prisma/client";
import { PagePaginationDto } from "./dto/page-pagination.dto";
import { CreatePopupDto } from "./dto/create-popup.dto";
import { UpdatePopupDto } from "./dto/update-popup.dto";
import { PopupsService } from "./popups.service";

//* 대시보드 팝업 - 관리는 POPUPS 기능을 가진 관리자, 노출 중인 팝업 조회는 회원 전체
@ApiTags('Popups (팝업)')
@Controller('common/popups')
export class PopupsController {

    constructor(
        private readonly popupsService: PopupsService,
    ){}

    // 고정 경로는 :id보다 먼저 선언한다 (active가 :id로 잡히지 않게)
    @Get('active')
    @Roles(UserRole.USER)
    @ApiOperation({ summary: '노출 중인 내 팝업', description: '지금 노출 기간(시작 <= 지금 < 종료)이고 내가 대상인 팝업. 대상 부서가 없으면 전체, 있으면 내 소속 부서나 그 상위 부서가 대상에 있어야 한다(상위 부서를 고르면 하위 부서 포함). 최근에 시작한 것부터. "오늘 하루 보지 않기"는 서버가 모르고 브라우저가 거른다.' })
    findActive( @User('id') userId: number ) {
        return this.popupsService.findActive( userId );
    }

    @Get()
    @RequireAdmin(AdminPermission.POPUPS)
    @ApiOperation({ summary: '(관리자) 팝업 목록', description: '등록순(id, order로 방향 지정) 페이지 목록. 본문은 빼고 준다. 대상 부서는 삭제된 부서도 deleted: true로 포함한다.' })
    @ApiBadRequestResponse({ description: '쿼리 검증 실패' })
    findList( @Query() query: PagePaginationDto ) {
        return this.popupsService.findList( query );
    }

    @Get(':id')
    @RequireAdmin(AdminPermission.POPUPS)
    @ApiOperation({ summary: '(관리자) 팝업 상세', description: '수정 화면용. 본문 HTML 포함.' })
    @ApiNotFoundResponse({ description: '없거나 삭제된 팝업' })
    findOne( @Param('id', ParseIntPipe) id: number ) {
        return this.popupsService.findOne( id );
    }

    @Post()
    @RequireAdmin(AdminPermission.POPUPS)
    @ApiOperation({ summary: '(관리자) 팝업 생성', description: '본문은 서버가 정제해서 저장하고, 본문 이미지(POST /common/files/images로 먼저 올린 내 이미지)를 팝업에 연결한다. 트랜잭션 안에서 팝업·대상 부서·이미지 연결·감사 로그를 함께 저장한다.' })
    @ApiBadRequestResponse({ description: '입력 검증 실패, 시작 >= 종료, 정제 후 빈 본문, 없거나 삭제된 부서, link가 사이트 안 주소가 아님' })
    create( @User('id') userId: number, @Body() body: CreatePopupDto ) {
        return this.popupsService.create( userId, body );
    }

    @Patch(':id')
    @RequireAdmin(AdminPermission.POPUPS)
    @ApiOperation({ summary: '(관리자) 팝업 수정', description: '보낸 필드만 바꾼다. 기간은 기존 값과 합친 뒤 시작 < 종료를 검사한다. departmentIds를 보내면 그 목록으로 바꾸고(빈 배열 = 전체), content를 보내면 본문 이미지도 본문 기준으로 맞춘다(빠진 이미지는 삭제).' })
    @ApiBadRequestResponse({ description: '입력 검증 실패, 시작 >= 종료, 정제 후 빈 본문, 없거나 삭제된 부서' })
    @ApiNotFoundResponse({ description: '없거나 삭제된 팝업' })
    update( @User('id') userId: number, @Param('id', ParseIntPipe) id: number, @Body() body: UpdatePopupDto ) {
        return this.popupsService.update( userId, id, body );
    }

    @Delete(':id')
    @RequireAdmin(AdminPermission.POPUPS)
    @ApiOperation({ summary: '(관리자) 팝업 삭제', description: 'soft delete. 본문 이미지도 함께 soft delete한다.' })
    @ApiNotFoundResponse({ description: '없거나 삭제된 팝업' })
    delete( @User('id') userId: number, @Param('id', ParseIntPipe) id: number ) {
        return this.popupsService.delete( userId, id );
    }
}
