-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('PARTNER_REVIEWED', 'PARTNER_DOCUMENT_REPLACED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'ZONE_CREATED', 'ZONE_UPDATED', 'TARIFF_SAVED', 'DELIVERY_CANCELLED', 'DELIVERY_INCIDENT', 'PASSWORD_RESET');

-- CreateEnum
CREATE TYPE "AuditTargetType" AS ENUM ('USER', 'SHOP', 'COURIER', 'COMPANY', 'ZONE', 'TARIFF', 'DELIVERY', 'DOCUMENT');

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "action" "AuditAction" NOT NULL,
    "actorId" TEXT,
    "actorRole" "Role",
    "targetType" "AuditTargetType",
    "targetId" TEXT,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_targetType_targetId_idx" ON "AuditLog"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");
