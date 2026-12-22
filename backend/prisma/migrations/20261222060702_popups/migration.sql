-- AlterEnum
ALTER TYPE "AdminPermission" ADD VALUE 'POPUPS';

-- AlterEnum
ALTER TYPE "AuditTargetType" ADD VALUE 'POPUP';

-- AlterEnum
ALTER TYPE "FileTargetType" ADD VALUE 'POPUP_IMAGE';

-- CreateTable
CREATE TABLE "popup_model" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "link" TEXT,
    "start_at" TIMESTAMP(3) NOT NULL,
    "end_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_id" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_id" INTEGER NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMP(3),
    "deleted_id" INTEGER,

    CONSTRAINT "popup_model_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "popup_department_model" (
    "popup_id" INTEGER NOT NULL,
    "department_id" INTEGER NOT NULL,

    CONSTRAINT "popup_department_model_pkey" PRIMARY KEY ("popup_id","department_id")
);

-- CreateIndex
CREATE INDEX "popup_model_deleted_start_at_end_at_idx" ON "popup_model"("deleted", "start_at", "end_at");

-- CreateIndex
CREATE INDEX "popup_department_model_department_id_idx" ON "popup_department_model"("department_id");

-- AddForeignKey
ALTER TABLE "popup_department_model" ADD CONSTRAINT "popup_department_model_popup_id_fkey" FOREIGN KEY ("popup_id") REFERENCES "popup_model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "popup_department_model" ADD CONSTRAINT "popup_department_model_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "department_model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
