import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class PickupPointsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByShop(shopId: string) {
    return this.prisma.pickupPoint.findMany({ where: { shopId } });
  }

  findOne(id: string, shopId: string) {
    return this.prisma.pickupPoint.findFirst({ where: { id, shopId } });
  }

  create(data: Prisma.PickupPointUncheckedCreateInput) {
    return this.prisma.pickupPoint.create({ data });
  }

  update(id: string, shopId: string, data: Prisma.PickupPointUpdateInput) {
    return this.prisma.pickupPoint.update({ where: { id, shopId }, data });
  }

  delete(id: string, shopId: string) {
    return this.prisma.pickupPoint.delete({ where: { id, shopId } });
  }
}
