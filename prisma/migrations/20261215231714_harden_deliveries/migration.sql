/*
  Warnings:

  - A unique constraint covering the columns `[shopId,idempotencyKey]` on the table `Delivery` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "pickedUpAt" TIMESTAMP(3),
ADD COLUMN     "pickupLatitude" DOUBLE PRECISION,
ADD COLUMN     "pickupLongitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "MissionProposal" ADD COLUMN     "expiresAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_shopId_idempotencyKey_key" ON "Delivery"("shopId", "idempotencyKey");
