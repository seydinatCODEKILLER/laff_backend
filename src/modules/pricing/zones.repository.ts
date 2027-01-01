import { Injectable } from '@nestjs/common';
import { Prisma, TimeSlot } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class ZonesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(onlyActive = false) {
    return this.prisma.zone.findMany({
      where: onlyActive ? { isActive: true } : {},
      orderBy: { name: 'asc' },
    });
  }

  findById(id: string) {
    return this.prisma.zone.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
  }

  create(data: Prisma.ZoneCreateInput) {
    return this.prisma.zone.create({ data });
  }

  update(id: string, data: Prisma.ZoneUpdateInput) {
    return this.prisma.zone.update({ where: { id }, data });
  }

  findZoneSlotConfigs(zoneIds: string[]) {
    if (zoneIds.length === 0) return Promise.resolve([]);
    return this.prisma.zoneSlot.findMany({
      where: { zoneId: { in: zoneIds } },
      orderBy: { slot: 'asc' },
      select: { zoneId: true, slot: true, startTime: true, endTime: true },
    });
  }

  /** Remplace la configuration d'une zone en une transaction. */
  replaceZoneSlots(
    zoneId: string,
    slots: { slot: TimeSlot; startTime: string; endTime: string }[],
  ) {
    return this.prisma.$transaction([
      this.prisma.zoneSlot.deleteMany({ where: { zoneId } }),
      this.prisma.zoneSlot.createMany({
        data: slots.map((entry) => ({ ...entry, zoneId })),
      }),
    ]);
  }
}
