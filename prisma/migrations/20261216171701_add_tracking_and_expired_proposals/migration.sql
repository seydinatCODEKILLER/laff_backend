/*
  Warnings:

  - A unique constraint covering the columns `[trackingToken]` on the table `Delivery` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "ProposalStatus" ADD VALUE 'EXPIRED';

-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "slotOverdueAlertedAt" TIMESTAMP(3),
ADD COLUMN     "trackingToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_trackingToken_key" ON "Delivery"("trackingToken");
