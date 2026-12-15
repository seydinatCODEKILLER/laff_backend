import { Injectable } from '@nestjs/common';
import { Prisma, VerificationStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const omit = { logoPublicId: true } as const;

@Injectable()
export class CompaniesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByManager(managerId: string) {
    return this.prisma.deliveryCompany.findMany({ where: { managerId }, omit });
  }

  findManaged(id: string, managerId: string) {
    return this.prisma.deliveryCompany.findFirst({
      where: { id, managerId },
      include: { zones: true },
    });
  }

  create(data: Prisma.DeliveryCompanyUncheckedCreateInput) {
    return this.prisma.deliveryCompany.create({ data, omit });
  }

  update(id: string, data: Prisma.DeliveryCompanyUpdateInput) {
    return this.prisma.deliveryCompany.update({ where: { id }, data, omit });
  }

  findByStatus(status: VerificationStatus) {
    return this.prisma.deliveryCompany.findMany({
      where: { status },
      omit,
    });
  }

  findById(id: string) {
    return this.prisma.deliveryCompany.findUnique({
      where: { id },
      include: { zones: { select: { id: true } } },
    });
  }

  findEligible(zoneId: string) {
    return this.prisma.deliveryCompany.findMany({
      where: { status: 'APPROVED', zones: { some: { id: zoneId } } },
      select: { id: true, name: true, phone: true },
    });
  }
}
