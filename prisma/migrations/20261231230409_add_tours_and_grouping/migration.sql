-- CreateEnum
CREATE TYPE "TourStatus" AS ENUM ('DRAFT', 'PROPOSED', 'PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "tourId" TEXT,
ADD COLUMN     "tourStopOrder" INTEGER;

-- AlterTable
ALTER TABLE "MissionProposal" ADD COLUMN     "tourId" TEXT,
ALTER COLUMN "deliveryId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Tour" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "pickupPointId" TEXT NOT NULL,
    "scheduledDate" DATE NOT NULL,
    "slot" "TimeSlot" NOT NULL,
    "status" "TourStatus" NOT NULL DEFAULT 'DRAFT',
    "courierId" TEXT,
    "createdById" TEXT NOT NULL,
    "distanceMeters" INTEGER,
    "durationMinutes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tour_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tour_reference_key" ON "Tour"("reference");

-- CreateIndex
CREATE INDEX "Tour_scheduledDate_slot_idx" ON "Tour"("scheduledDate", "slot");

-- CreateIndex
CREATE INDEX "Tour_status_idx" ON "Tour"("status");

-- CreateIndex
CREATE INDEX "Delivery_tourId_idx" ON "Delivery"("tourId");

-- CreateIndex
CREATE INDEX "MissionProposal_tourId_idx" ON "MissionProposal"("tourId");

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionProposal" ADD CONSTRAINT "MissionProposal_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tour" ADD CONSTRAINT "Tour_pickupPointId_fkey" FOREIGN KEY ("pickupPointId") REFERENCES "PickupPoint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tour" ADD CONSTRAINT "Tour_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "Courier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
