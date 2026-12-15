-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "courierEarning" INTEGER,
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "payeeCompanyId" TEXT;
