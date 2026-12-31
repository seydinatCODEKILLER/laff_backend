import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CloudinaryService } from '../../integrations/cloudinary/cloudinary.service.js';
import {
  AuditTargetType,
  DocumentType,
  PartnerType,
  VerificationStatus,
} from '../../generated/prisma/client.js';
import { CompaniesRepository } from '../companies/companies.repository.js';
import { CouriersRepository } from '../couriers/couriers.repository.js';
import { ShopsRepository } from '../shops/shops.repository.js';
import { ReviewDto } from './dto/verification.dto.js';
import { VerificationRepository } from './verification.repository.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AUDIT_EVENT } from '../../common/events/audit-event.js';

const VERDICTS: Record<VerificationStatus, string> = {
  APPROVED: 'approuvé',
  REJECTED: 'rejeté',
  SUSPENDED: 'suspendu',
  PENDING: 'remis en attente',
};

const DOCUMENT_LABELS: Record<DocumentType, string> = {
  ID_CARD: "pièce d'identité",
  DRIVING_LICENSE: 'permis de conduire',
  VEHICLE_REGISTRATION: 'carte grise du véhicule',
  INSURANCE: 'assurance',
  BUSINESS_REGISTRATION: 'registre du commerce',
};

@Injectable()
export class VerificationService {
  constructor(
    private readonly verification: VerificationRepository,
    private readonly shops: ShopsRepository,
    private readonly couriers: CouriersRepository,
    private readonly companies: CompaniesRepository,
    private readonly cloudinary: CloudinaryService,
    private readonly events: EventEmitter2,
  ) {}

  async upload(
    targetType: PartnerType,
    targetId: string,
    userId: string,
    type: DocumentType,
    buffer: Buffer,
  ) {
    const partner = await this.getOwned(targetType, targetId, userId);
    if (partner.status === 'SUSPENDED')
      throw new ForbiddenException('Profil suspendu');

    const old = await this.verification.findDocument(
      targetType,
      targetId,
      type,
    );
    const file = await this.cloudinary.uploadDocument(buffer);
    const saved = await this.verification.saveDocument({
      targetType,
      targetId,
      type,
      publicId: file.public_id,
      format: file.format,
    });
    await this.setStatus(targetType, targetId, 'PENDING');
    if (old) await this.cloudinary.deleteDocument(old.publicId);
    if (old && partner.status === 'APPROVED') {
      const label = await this.verification.findPartnerLabel(
        targetType,
        targetId,
      );
      this.events.emit(AUDIT_EVENT, {
        action: 'PARTNER_DOCUMENT_REPLACED',
        actorId: userId,
        targetType: targetType as AuditTargetType,
        targetId,
        description: `Partenaire « ${label ?? targetId} » : ${DOCUMENT_LABELS[type]} remplacée`,
        metadata: { documentType: type },
      });
    }
    return { id: saved.id, type: saved.type, createdAt: saved.createdAt };
  }

  async findOwnDocuments(
    targetType: PartnerType,
    targetId: string,
    userId: string,
  ) {
    await this.getOwned(targetType, targetId, userId);
    const documents = await this.verification.findDocuments(
      targetType,
      targetId,
    );
    return documents.map(({ id, type, createdAt }) => ({
      id,
      type,
      createdAt,
    }));
  }

  async getLatestReview(
    targetType: PartnerType,
    targetId: string,
    userId: string,
  ) {
    await this.getOwned(targetType, targetId, userId);
    const review = await this.verification.findLatestReview(
      targetType,
      targetId,
    );
    if (!review) return null;
    return {
      status: review.status,
      reason: review.reason,
      createdAt: review.createdAt,
    };
  }

  async getOwnDocumentUrl(
    targetType: PartnerType,
    targetId: string,
    userId: string,
    documentId: string,
  ) {
    await this.getOwned(targetType, targetId, userId);
    const document = await this.verification.findDocumentById(
      targetType,
      targetId,
      documentId,
    );
    if (!document) throw new NotFoundException('Document introuvable');
    return {
      url: this.cloudinary.documentUrl(document.publicId, document.format),
    };
  }

  async findPending() {
    const [shops, couriers, companies] = await Promise.all([
      this.shops.findByStatus('PENDING'),
      this.couriers.findByStatus('PENDING'),
      this.companies.findByStatus('PENDING'),
    ]);
    return { shops, couriers, companies };
  }

  async findDetails(targetType: PartnerType, targetId: string) {
    const [documents, reviews] = await Promise.all([
      this.verification.findDocuments(targetType, targetId),
      this.verification.findReviews(targetType, targetId),
    ]);
    return {
      documents: documents.map((d) => ({
        id: d.id,
        type: d.type,
        createdAt: d.createdAt,
        url: this.cloudinary.documentUrl(d.publicId, d.format),
      })),
      reviews,
    };
  }

  async review(
    targetType: PartnerType,
    targetId: string,
    adminId: string,
    dto: ReviewDto,
  ) {
    if (
      targetType === 'COURIER' &&
      dto.status !== 'APPROVED' &&
      (await this.couriers.countActiveMissions(targetId)) > 0
    ) {
      throw new ConflictException(
        "Réattribuez d'abord les missions en cours de ce livreur",
      );
    }
    if (dto.status === 'APPROVED') {
      const documents = await this.verification.findDocuments(
        targetType,
        targetId,
      );
      if (documents.length === 0)
        throw new BadRequestException('Aucun document à valider');
    }
    await this.setStatus(targetType, targetId, dto.status);
    const review = await this.verification.createReview({
      targetType,
      targetId,
      adminId,
      ...dto,
    });
    const label = await this.verification.findPartnerLabel(
      targetType,
      targetId,
    );
    this.events.emit(AUDIT_EVENT, {
      action: 'PARTNER_REVIEWED',
      actorId: adminId,
      targetType: targetType as AuditTargetType,
      targetId,
      description: `Partenaire « ${label ?? targetId} » ${VERDICTS[dto.status]}`,
      metadata: {
        status: dto.status,
        ...(dto.reason && { reason: dto.reason }),
      },
    });
    return review;
  }

  private async getOwned(type: PartnerType, id: string, userId: string) {
    let partner: { status: VerificationStatus } | null = null;

    if (type === 'SHOP') {
      const shop = await this.shops.findAccessible(id, userId);
      if (shop?.ownerId === userId) partner = shop;
    } else if (type === 'COURIER') {
      const courier = await this.couriers.findByUserId(userId);
      if (courier?.id === id) partner = courier;
    } else {
      partner = await this.companies.findManaged(id, userId);
    }

    if (!partner) throw new NotFoundException('Profil introuvable');
    return partner;
  }

  private async setStatus(
    type: PartnerType,
    id: string,
    status: VerificationStatus,
  ) {
    if (type === 'SHOP') await this.shops.update(id, { status });
    else if (type === 'COMPANY') await this.companies.update(id, { status });
    else {
      await this.couriers.update(id, {
        status,
        ...(status !== 'APPROVED' && { isAvailable: false }),
      });
    }
  }
}
