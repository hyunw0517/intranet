import { Module } from '@nestjs/common';
import { CommonService } from './common.service';
import { CommonController } from './common.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';
import { fileStorageProvider } from './storage/file-storage.provider';
import { AuditService } from './audit.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { AddonsController } from './addons.controller';
import { AddonsService } from './addons.service';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsService } from './audit-logs.service';
import { HolidaysController } from './holidays.controller';
import { HolidaysService } from './holidays.service';
import { PopupsController } from './popups.controller';
import { PopupsService } from './popups.service';

// 핵심 공통 모듈: 파일·알림·감사 로그·팝업·켜진 애드온 목록
// 업무 모듈이 이 모듈을 import하므로, 여기서 업무 모듈을 import하면 순환 참조가 된다.
@Module({
  controllers: [CommonController, FilesController, NotificationsController, AddonsController, AuditLogsController, HolidaysController, PopupsController],
  providers: [
    CommonService,
    FilesService,
    AuditService,
    AuditLogsService,
    HolidaysService,
    PopupsService,
    NotificationsService,
    AddonsService,
    fileStorageProvider, // 파일 저장소: .env의 FILE_STORAGE로 로컬 디스크 / S3 선택
  ],
  exports: [CommonService, FilesService, AuditService, NotificationsService, AddonsService],
  imports: [
     PrismaModule,
  ],
})
export class CommonModule {}
