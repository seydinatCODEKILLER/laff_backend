import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class TariffsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.tariff.findMany({
      include: { zoneA: true, zoneB: true },
    });
  }

  findByPair(zoneAId: string, zoneBId: string) {
    return this.prisma.tariff.findUnique({
      where: { zoneAId_zoneBId: { zoneAId, zoneBId } },
      include: { zoneA: true, zoneB: true },
    });
  }

  save(
    zoneAId: string,
    zoneBId: string,
    standardPrice: number,
    economyPrice: number,
  ) {
    const prices = { standardPrice, economyPrice };
    return this.prisma.tariff.upsert({
      where: { zoneAId_zoneBId: { zoneAId, zoneBId } },
      create: { zoneAId, zoneBId, ...prices },
      update: prices,
      include: { zoneA: true, zoneB: true },
    });
  }
}
