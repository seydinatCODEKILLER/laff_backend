-- CreateEnum
CREATE TYPE "PartnerType" AS ENUM ('SHOP', 'COURIER', 'COMPANY');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('ID_CARD', 'DRIVING_LICENSE', 'VEHICLE_REGISTRATION', 'INSURANCE', 'BUSINESS_REGISTRATION');

-- CreateTable
CREATE TABLE "VerificationDocument" (
    "id" TEXT NOT NULL,
    "targetType" "PartnerType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "type" "DocumentType" NOT NULL,
    "publicId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationReview" (
    "id" TEXT NOT NULL,
    "targetType" "PartnerType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "status" "VerificationStatus" NOT NULL,
    "reason" TEXT,
    "adminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VerificationDocument_targetType_targetId_type_key" ON "VerificationDocument"("targetType", "targetId", "type");

-- CreateIndex
CREATE INDEX "VerificationReview_targetType_targetId_idx" ON "VerificationReview"("targetType", "targetId");
