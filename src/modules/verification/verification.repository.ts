import { Injectable } from '@nestjs/common';
import {
  Prisma,
  PartnerType,
  DocumentType,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class VerificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  findDocuments(targetType: PartnerType, targetId: string) {
    return this.prisma.verificationDocument.findMany({
      where: { targetType, targetId },
    });
  }

  findDocument(targetType: PartnerType, targetId: string, type: DocumentType) {
    return this.prisma.verificationDocument.findUnique({
      where: { targetType_targetId_type: { targetType, targetId, type } },
    });
  }

  saveDocument(data: Prisma.VerificationDocumentCreateInput) {
    const { targetType, targetId, type, publicId, format } = data;
    return this.prisma.verificationDocument.upsert({
      where: { targetType_targetId_type: { targetType, targetId, type } },
      create: data,
      update: { publicId, format, createdAt: new Date() },
    });
  }

  findReviews(targetType: PartnerType, targetId: string) {
    return this.prisma.verificationReview.findMany({
      where: { targetType, targetId },
      orderBy: { createdAt: 'desc' },
    });
  }

  findLatestReview(targetType: PartnerType, targetId: string) {
    return this.prisma.verificationReview.findFirst({
      where: { targetType, targetId },
      orderBy: { createdAt: 'desc' },
    });
  }

  createReview(data: Prisma.VerificationReviewCreateInput) {
    return this.prisma.verificationReview.create({ data });
  }

  findDocumentById(targetType: PartnerType, targetId: string, id: string) {
    return this.prisma.verificationDocument.findFirst({
      where: { id, targetType, targetId },
    });
  }

  /** Nom lisible du partenaire, pour les messages et le journal d'audit. */
  async findPartnerLabel(
    targetType: PartnerType,
    targetId: string,
  ): Promise<string | null> {
    if (targetType === 'SHOP') {
      const shop = await this.prisma.shop.findUnique({
        where: { id: targetId },
        select: { name: true },
      });
      return shop?.name ?? null;
    }
    if (targetType === 'COMPANY') {
      const company = await this.prisma.deliveryCompany.findUnique({
        where: { id: targetId },
        select: { name: true },
      });
      return company?.name ?? null;
    }
    const courier = await this.prisma.courier.findUnique({
      where: { id: targetId },
      select: {
        user: { select: { firstName: true, lastName: true } },
      },
    });
    return courier
      ? `${courier.user.firstName} ${courier.user.lastName}`
      : null;
  }
}
