import { Injectable } from '@nestjs/common';
import { Prisma, VerificationStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const omit = { logoPublicId: true } as const;

@Injectable()
export class ShopsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private accessibleBy(userId: string): Prisma.ShopWhereInput {
    return { OR: [{ ownerId: userId }, { members: { some: { userId } } }] };
  }

  findAll(userId: string) {
    return this.prisma.shop.findMany({
      where: this.accessibleBy(userId),
      omit,
    });
  }

  findAccessible(id: string, userId: string) {
    return this.prisma.shop.findFirst({
      where: { id, ...this.accessibleBy(userId) },
    });
  }

  create(data: Prisma.ShopUncheckedCreateInput) {
    return this.prisma.shop.create({ data, omit });
  }

  update(id: string, data: Prisma.ShopUpdateInput) {
    return this.prisma.shop.update({ where: { id }, data, omit });
  }

  findMembers(shopId: string) {
    return this.prisma.shopMember.findMany({
      where: { shopId },
      select: {
        user: {
          select: { id: true, firstName: true, lastName: true, phone: true },
        },
      },
    });
  }

  addMember(shopId: string, userId: string) {
    return this.prisma.shopMember.create({ data: { shopId, userId } });
  }

  removeMember(shopId: string, userId: string) {
    return this.prisma.shopMember.delete({
      where: { shopId_userId: { shopId, userId } },
    });
  }

  findByStatus(status: VerificationStatus) {
    return this.prisma.shop.findMany({ where: { status }, omit });
  }
}
