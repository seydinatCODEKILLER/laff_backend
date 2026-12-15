import { Injectable } from '@nestjs/common';
import { DeliveryStatus, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class DeliveriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.DeliveryUncheckedCreateInput) {
    return this.prisma.delivery.create({
      data: {
        ...data,
        history: { create: { status: 'NEW', changedById: data.createdById } },
      },
    });
  }

  findMany(where: Prisma.DeliveryWhereInput, page: number, limit: number) {
    return this.prisma.$transaction([
      this.prisma.delivery.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.delivery.count({ where }),
    ]);
  }

  findOne(id: string, shopId: string) {
    return this.prisma.delivery.findFirst({
      where: { id, shopId },
      include: { history: { orderBy: { createdAt: 'asc' } } },
    });
  }

  changeStatus(
    id: string,
    from: DeliveryStatus,
    to: DeliveryStatus,
    userId: string,
    note?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.delivery.update({
        where: { id, status: from },
        data: { status: to },
      });
      await tx.deliveryStatusHistory.create({
        data: { deliveryId: id, status: to, changedById: userId, note },
      });
      return delivery;
    });
  }
}
