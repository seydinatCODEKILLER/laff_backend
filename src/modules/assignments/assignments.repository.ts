import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DeliveriesRepository } from '../deliveries/deliveries.repository.js';

@Injectable()
export class AssignmentsRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly deliveries: DeliveriesRepository,
  ) {}

  create(data: Prisma.MissionProposalUncheckedCreateInput) {
    return this.prisma.missionProposal.create({ data });
  }

  findOnePending(where: Prisma.MissionProposalWhereInput) {
    return this.prisma.missionProposal.findFirst({
      where: { ...where, status: 'PENDING', expiresAt: { gt: new Date() } },
    });
  }

  findPending(where: Prisma.MissionProposalWhereInput) {
    return this.prisma.missionProposal.findMany({
      where: {
        ...where,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
        delivery: { status: 'CONFIRMED' },
      },
      select: {
        id: true,
        createdAt: true,
        expiresAt: true,
        delivery: {
          select: {
            reference: true,
            pickupAddress: true,
            pickupLatitude: true,
            pickupLongitude: true,
            parcelSize: true,
            mode: true,
            scheduledDate: true,
            slot: true,
            price: true,
            fromZone: { select: { name: true } },
            toZone: { select: { name: true } },
          },
        },
      },
    });
  }

  reject(id: string) {
    return this.prisma.missionProposal.update({
      where: { id, status: 'PENDING' },
      data: { status: 'REJECTED', respondedAt: new Date() },
    });
  }

  async expirePending() {
    const expired = await this.prisma.missionProposal.findMany({
      where: { status: 'PENDING', expiresAt: { lte: new Date() } },
      select: { id: true },
    });
    if (expired.length === 0) return [];
    await this.prisma.missionProposal.updateMany({
      where: { id: { in: expired.map((p) => p.id) }, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
    return expired;
  }

  accept(id: string, deliveryId: string, courierId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.missionProposal.update({
        where: { id, status: 'PENDING', expiresAt: { gt: new Date() } },
        data: { status: 'ACCEPTED', respondedAt: new Date() },
      });
      await this.deliveries.assign(tx, deliveryId, courierId, userId);
    });
  }
}
