import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AuditTargetType, FileTargetType, Prisma } from "src/generated/prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { AuditService, TargetAudit } from "./audit.service";
import { FilesService } from "./files.service";
import { FileKind } from "./const/file.const";
import { PagePaginationDto } from "./dto/page-pagination.dto";
import { CreatePopupDto } from "./dto/create-popup.dto";
import { UpdatePopupDto } from "./dto/update-popup.dto";
import { PaginatePage } from "./util/pagination.util";
import { extractImageNames, sanitizeEditorHtml } from "./util/sanitize-html.util";
import { diffChanges } from "./util/audit-detail.util";
import { getSelfAndAncestorIds } from "./util/tree.util";

// 관리 화면 목록·상세 공용 (대상 부서는 삭제된 부서도 보여 준다 - 누구에게도 맞지 않게 된 대상을 알 수 있게)
const popupAdminSelect = {
    id: true,
    title: true,
    link: true,
    startAt: true,
    endAt: true,
    createdAt: true,
    updatedAt: true,
    departments: {
        select: { department: { select: { id: true, name: true, deleted: true } } },
        orderBy: { departmentId: 'asc' },
    },
} satisfies Prisma.PopupSelect;

type PopupAdminRow = Prisma.PopupGetPayload<{ select: typeof popupAdminSelect }>;

//* 대시보드 팝업 (관리자 기능 POPUPS로 관리, 직원 대시보드에 노출)
// 게시글과 별도로 둔다: 노출 기간·대상은 게시글에 없는 정보고, 게시판 권한과 노출 대상이 맞지 않기 때문.
@Injectable()
export class PopupsService {

    private readonly audit: TargetAudit;

    constructor(
        private readonly prisma: PrismaService,
        private readonly filesService: FilesService,
        auditService: AuditService,
    ){
        this.audit = auditService.target( AuditTargetType.POPUP );
    }

    //* 지금 노출 중이고 이 회원이 대상인 팝업 (최근에 시작한 것부터)
    // 대상 판단: 팝업 대상 부서가 없으면 전체, 있으면 "내 소속 부서 + 그 상위 부서" 중 하나가 대상에 있어야 한다.
    async findActive( userId: number ) {
        const [memberships, departments] = await Promise.all([
            this.prisma.userDepartment.findMany({
                select: { departmentId: true },
                where: { userId, deleted: false, department: { deleted: false } },
            }),
            // 상위 부서를 찾기 위한 부서 트리 (부서 수가 적어 전체를 읽는다)
            this.prisma.department.findMany({
                select: { id: true, parentDepartmentId: true },
                where: { deleted: false },
            }),
        ]);

        const parentOf = new Map( departments.map( ( d ) => [ d.id, d.parentDepartmentId ] ) );
        const myDepartmentIds = [ ...new Set( memberships.flatMap( ( m ) => getSelfAndAncestorIds( m.departmentId, parentOf ) ) ) ];
        const now = new Date();

        return this.prisma.popup.findMany({
            select: { id: true, title: true, content: true, link: true, startAt: true, endAt: true },
            where: {
                deleted: false,
                startAt: { lte: now },
                endAt: { gt: now },
                OR: [
                    { departments: { none: {} } },
                    { departments: { some: { departmentId: { in: myDepartmentIds } } } },
                ],
            },
            orderBy: [ { startAt: 'desc' }, { id: 'desc' } ],
        });
    }

    //* (관리자) 목록 - 등록순(id), 본문은 빼고 준다
    async findList( query: PagePaginationDto ) {
        const where: Prisma.PopupWhereInput = { deleted: false };

        const result = await PaginatePage( query,
            ( page ) => this.prisma.popup.findMany({
                select: popupAdminSelect,
                where,
                orderBy: { id: query.order },
                ...page,
            }),
            () => this.prisma.popup.count({ where }),
        );

        return { ...result, data: result.data.map( ( row ) => this.toAdminResponse( row ) ) };
    }

    //* (관리자) 상세 - 수정 화면용 (본문 포함)
    async findOne( id: number ) {
        const row = await this.prisma.popup.findFirst({
            select: { ...popupAdminSelect, content: true },
            where: { id, deleted: false },
        });

        if( !row ){
            throw new NotFoundException('팝업을 찾을 수 없습니다.');
        }

        return { ...this.toAdminResponse( row ), content: row.content };
    }

    //* (관리자) 생성
    async create( userId: number, body: CreatePopupDto ) {
        this.assertPeriod( body.startAt, body.endAt );

        const departmentIds = await this.validateDepartmentIds( body.departmentIds ?? [] );
        const { content, imageIds } = await this.toContentFields( body.content, userId, null );
        const link = this.normalizeLink( body.link );

        const created = await this.prisma.$transaction( async ( tx ) => {
            const popup = await tx.popup.create({
                select: { id: true },
                data: {
                    title: body.title,
                    content,
                    link,
                    startAt: body.startAt,
                    endAt: body.endAt,
                    departments: { create: departmentIds.map( ( departmentId ) => ({ departmentId }) ) },
                    createdId: userId,
                    updatedId: userId,
                },
            });

            await this.syncImages( tx, popup.id, userId, imageIds );

            await this.audit.created( tx, popup.id, `팝업 생성: ${body.title}`, {
                link,
                startAt: body.startAt,
                endAt: body.endAt,
                departmentIds,
                imageIds,
            });

            return popup;
        });

        return this.findOne( created.id );
    }

    //* (관리자) 수정 - 보낸 필드만 바꾼다
    async update( userId: number, id: number, body: UpdatePopupDto ) {
        const before = await this.findOne( id );

        // 기간은 기존 값과 합친 뒤 검사한다 (시작만 바꿔도 종료와 비교되게)
        this.assertPeriod( body.startAt ?? before.startAt, body.endAt ?? before.endAt );

        const departmentIds = body.departmentIds !== undefined
            ? await this.validateDepartmentIds( body.departmentIds )
            : undefined;
        // 본문을 보내지 않았으면 이미지도 그대로 둔다
        const contentFields = body.content !== undefined
            ? await this.toContentFields( body.content, userId, id )
            : undefined;
        const link = body.link !== undefined ? this.normalizeLink( body.link ) : undefined;

        await this.prisma.$transaction( async ( tx ) => {
            const changedFields = {
                title: body.title,
                link,
                startAt: body.startAt,
                endAt: body.endAt,
            };

            // 삭제되지 않은 행만 바꾼다. 확인(findOne)과 이 사이에 삭제됐으면 0행 → 404로 전체 롤백
            await this.updateLivePopup( tx, id, {
                ...changedFields,
                content: contentFields?.content,
                updatedId: userId,
            });

            if( departmentIds !== undefined ){
                await tx.popupDepartment.deleteMany({ where: { popupId: id } });
                await tx.popupDepartment.createMany({ data: departmentIds.map( ( departmentId ) => ({ popupId: id, departmentId }) ) });
            }

            if( contentFields ){
                await this.syncImages( tx, id, userId, contentFields.imageIds );
            }

            const beforeValues = {
                ...before,
                departmentIds: before.departments.map( ( d ) => d.id ),
            };

            await this.audit.updated( tx, id, `팝업 수정: ${body.title ?? before.title}`,
                diffChanges( beforeValues, { ...changedFields, departmentIds } ),
                {
                    contentChanged: contentFields !== undefined && contentFields.content !== before.content,
                    ...( contentFields && { imageIds: contentFields.imageIds } ),
                },
            );
        });

        return this.findOne( id );
    }

    //* (관리자) 삭제 - 팝업과 본문 이미지를 함께 soft delete
    async delete( userId: number, id: number ) {
        const popup = await this.findOne( id );

        await this.prisma.$transaction( async ( tx ) => {
            // 동시에 두 번 지우면 한쪽만 1행을 바꾸고 다른 쪽은 404 (삭제 감사 로그가 두 번 남지 않게)
            await this.updateLivePopup( tx, id, { deleted: true, deletedAt: new Date(), deletedId: userId, updatedId: userId } );

            await this.filesService.softDeleteByTarget( tx, [ FileTargetType.POPUP_IMAGE ], id, userId );

            await this.audit.deleted( tx, id, `팝업 삭제: ${popup.title}` );
        });

        return true;
    }

    //* 삭제되지 않은 팝업만 조건부 UPDATE (바뀐 행이 없으면 404)
    private async updateLivePopup( tx: Prisma.TransactionClient, id: number, data: Prisma.PopupUpdateManyMutationInput ){
        const { count } = await tx.popup.updateMany({ where: { id, deleted: false }, data });
        if( count === 0 ){
            throw new NotFoundException('팝업을 찾을 수 없습니다.');
        }
    }

    //* 노출 기간: 시작 < 종료 (지난 기간도 저장할 수 있다)
    private assertPeriod( startAt: Date, endAt: Date ){
        if( startAt >= endAt ){
            throw new BadRequestException('노출 종료 일시는 시작 일시보다 늦어야 합니다.');
        }
    }

    //* 대상 부서: 중복 제거 + 삭제되지 않은 부서만 (id 오름차순)
    private async validateDepartmentIds( ids: number[] ){
        // 정렬해 두면 감사 로그 비교에서 순서만 다른 목록을 변경으로 보지 않는다
        const unique = [ ...new Set( ids ) ].sort( ( a, b ) => a - b );
        if( unique.length === 0 ){
            return unique;
        }

        const count = await this.prisma.department.count({
            where: { id: { in: unique }, deleted: false },
        });

        if( count !== unique.length ){
            throw new BadRequestException('존재하지 않는 부서가 포함되어 있습니다.');
        }

        return unique;
    }

    //* 빈 문자열은 "없음"(null)으로 저장
    private normalizeLink( link: string | null | undefined ){
        const trimmed = link?.trim();
        return trimmed ? trimmed : null;
    }

    //* 본문 정제 (생성·수정 공용)
    // 본문 이미지는 내가 올린 미연결 이미지와 이 팝업에 이미 연결된 이미지만 남긴다.
    // 다른 대상의 이미지 주소를 붙여 넣으면 그 대상이 지워질 때 같이 깨지기 때문이다.
    private async toContentFields( input: string, userId: number, popupId: number | null ){
        const first = sanitizeEditorHtml( input );
        const names = extractImageNames( first.html );
        const usable = await this.filesService.findUsableImages( names, userId, FileTargetType.POPUP_IMAGE, popupId );

        // 쓸 수 없는 이미지가 있을 때만 한 번 더 정제해 제거한다.
        const { html } = usable.size === names.length
            ? first
            : sanitizeEditorHtml( first.html, { allowImage: ( name ) => usable.has( name ) } );

        if( !html ){
            throw new BadRequestException('팝업 내용을 입력하세요.');
        }

        const imageIds = extractImageNames( html ).map( ( name ) => usable.get( name )! );

        return { content: html, imageIds };
    }

    //* 본문 이미지 연결 (본문 기준으로 맞춘다, 본문에서 지운 이미지는 삭제)
    private async syncImages( tx: Prisma.TransactionClient, popupId: number, userId: number, imageIds: number[] ){
        await this.filesService.syncTargetFiles( tx, {
            kind: FileKind.IMAGE,
            targetType: FileTargetType.POPUP_IMAGE,
            targetId: popupId,
            fileIds: imageIds,
            userId,
        });
    }

    private toAdminResponse( row: PopupAdminRow ){
        const { departments, ...rest } = row;
        return {
            ...rest,
            departments: departments.map( ( d ) => d.department ),
        };
    }
}
