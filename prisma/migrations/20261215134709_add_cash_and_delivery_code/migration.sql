-- CreateEnum
CREATE TYPE "CashPayer" AS ENUM ('SHOP', 'RECIPIENT');

-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "cashPayer" "CashPayer" NOT NULL DEFAULT 'RECIPIENT',
ADD COLUMN     "codeAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "deliveryCode" TEXT,
ADD COLUMN     "paidAt" TIMESTAMP(3);
