-- CreateTable
CREATE TABLE "ZoneSlot" (
    "id" TEXT NOT NULL,
    "zoneId" TEXT NOT NULL,
    "slot" "TimeSlot" NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ZoneSlot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ZoneSlot_zoneId_slot_key" ON "ZoneSlot"("zoneId", "slot");

-- AddForeignKey
ALTER TABLE "ZoneSlot" ADD CONSTRAINT "ZoneSlot_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "Zone"("id") ON DELETE CASCADE ON UPDATE CASCADE;
