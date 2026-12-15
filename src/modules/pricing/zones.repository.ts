import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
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

  create(data: Prisma.ZoneCreateInput) {
    return this.prisma.zone.create({ data });
  }

  update(id: string, data: Prisma.ZoneUpdateInput) {
    return this.prisma.zone.update({ where: { id }, data });
  }
}
