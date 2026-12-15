-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- CreateTable
CREATE TABLE "MissionProposal" (
    "id" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "courierId" TEXT,
    "companyId" TEXT,
    "status" "ProposalStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "MissionProposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MissionProposal_deliveryId_idx" ON "MissionProposal"("deliveryId");

-- CreateIndex
CREATE INDEX "MissionProposal_courierId_status_idx" ON "MissionProposal"("courierId", "status");

-- CreateIndex
CREATE INDEX "MissionProposal_companyId_status_idx" ON "MissionProposal"("companyId", "status");

-- AddForeignKey
ALTER TABLE "MissionProposal" ADD CONSTRAINT "MissionProposal_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionProposal" ADD CONSTRAINT "MissionProposal_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "Courier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionProposal" ADD CONSTRAINT "MissionProposal_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "DeliveryCompany"("id") ON DELETE SET NULL ON UPDATE CASCADE;
