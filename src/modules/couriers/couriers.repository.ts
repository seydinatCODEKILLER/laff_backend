import { Injectable } from '@nestjs/common';
import { Prisma, VerificationStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const company = { select: { id: true, name: true, phone: true } } as const;
const ACTIVE = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'INCIDENT'] as const;

@Injectable()
export class CouriersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUserId(userId: string) {
    return this.prisma.courier.findUnique({
      where: { userId },
      include: { company, zones: true },
    });
  }

  create(data: Prisma.CourierUncheckedCreateInput) {
    return this.prisma.courier.create({ data });
  }

  update(id: string, data: Prisma.CourierUpdateInput) {
    return this.prisma.courier.update({ where: { id }, data });
  }

  findByCompany(companyId: string) {
    return this.prisma.courier.findMany({
      where: { companyId },
      select: {
        id: true,
        vehicleType: true,
        isAvailable: true,
        status: true,
        user: {
          select: {
            firstName: true,
            lastName: true,
            phone: true,
            avatarUrl: true,
          },
        },
      },
    });
  }

  removeFromCompany(id: string, companyId: string) {
    return this.prisma.courier.update({
      where: { id, companyId },
      data: { companyId: null, isAvailable: false },
    });
  }

  findInvitations(courierId: string) {
    return this.prisma.companyInvitation.findMany({
      where: { courierId },
      select: { createdAt: true, company },
    });
  }

  invite(companyId: string, courierId: string) {
    return this.prisma.companyInvitation.create({
      data: { companyId, courierId },
    });
  }

  deleteInvitation(companyId: string, courierId: string) {
    return this.prisma.companyInvitation.delete({
      where: { companyId_courierId: { companyId, courierId } },
    });
  }

  acceptInvitation(companyId: string, courierId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.companyInvitation.delete({
        where: { companyId_courierId: { companyId, courierId } },
      });
      await tx.courier.update({
        where: { id: courierId, companyId: null },
        data: { companyId },
      });
      await tx.companyInvitation.deleteMany({ where: { courierId } });
    });
  }

  findByStatus(status: VerificationStatus) {
    return this.prisma.courier.findMany({
      where: { status },
      include: {
        user: { select: { firstName: true, lastName: true, phone: true } },
      },
    });
  }

  findById(id: string) {
    return this.prisma.courier.findUnique({
      where: { id },
      include: { zones: { select: { id: true } } },
    });
  }

  findEligible(zoneId: string) {
    return this.prisma.courier.findMany({
      where: {
        status: 'APPROVED',
        isAvailable: true,
        zones: { some: { id: zoneId } },
      },
      include: {
        user: { select: { firstName: true, lastName: true, phone: true } },
      },
    });
  }

  async countActiveMissions(id: string) {
    const courier = await this.prisma.courier.findUnique({
      where: { id },
      select: {
        _count: {
          select: { deliveries: { where: { status: { in: [...ACTIVE] } } } },
        },
      },
    });
    return courier?._count.deliveries ?? 0;
  }

  /** Livreur restreint à une entreprise, pour son gestionnaire. */
  findByIdAndCompany(id: string, companyId: string) {
    return this.prisma.courier.findFirst({
      where: { id, companyId },
      select: { id: true, status: true, isAvailable: true },
    });
  }
}
