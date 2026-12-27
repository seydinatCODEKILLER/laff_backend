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
}
