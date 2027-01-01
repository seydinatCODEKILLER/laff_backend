import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Accès aux adresses e-mails des acteurs concernés par une livraison.
 * Un e-mail est toujours optionnel (User.email est nullable) : le service
 * de notification ignore simplement les destinataires sans adresse.
 */
@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Livraison avec tout le nécessaire pour un e-mail (zones, boutique, coursier, dernière note d'historique). */
  findDelivery(deliveryId: string) {
    return this.prisma.delivery.findUnique({
      where: { id: deliveryId },
      select: {
        shopId: true,
        reference: true,
        status: true,
        mode: true,
        price: true,
        scheduledDate: true,
        slot: true,
        pickupAddress: true,
        pickupLatitude: true,
        pickupLongitude: true,
        dropoffAddress: true,
        recipientName: true,
        recipientPhone: true,
        courierEarning: true,
        deliveredAt: true,
        createdAt: true,
        shop: { select: { name: true } },
        courier: { select: { id: true, companyId: true } },
        fromZone: { select: { name: true } },
        toZone: { select: { name: true } },
        history: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { note: true, status: true },
        },
      },
    });
  }

    /** Tournée avec son circuit, pour les e-mails de tournée (phase 2). */
  findTour(tourId: string) {
    return this.prisma.tour.findUnique({
      where: { id: tourId },
      select: {
        reference: true,
        scheduledDate: true,
        slot: true,
        distanceMeters: true,
        durationMinutes: true,
        pickupPoint: {
          select: { address: true, shop: { select: { name: true } } },
        },
        deliveries: {
          orderBy: { tourStopOrder: 'asc' },
          select: {
            reference: true,
            recipientName: true,
            dropoffAddress: true,
            price: true,
          },
        },
      },
    });
  }

  /** E-mails du propriétaire et des collaborateurs d'une boutique. */
  shopEmails(shopId: string) {
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        email: { not: null },
        OR: [
          { ownedShops: { some: { id: shopId } } },
          { shopMemberships: { some: { shopId } } },
        ],
      },
      select: { email: true },
    });
  }

  /** E-mails des administrateurs actifs. */
  adminEmails() {
    return this.prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true, email: { not: null } },
      select: { email: true },
    });
  }

  /** E-mail de l'utilisateur derrière un profil livreur. */
  courierEmail(courierId: string) {
    return this.prisma.courier.findUnique({
      where: { id: courierId },
      select: { user: { select: { email: true } } },
    });
  }

  /** E-mail du gérant d'une entreprise de livraison. */
  companyManagerEmail(companyId: string) {
    return this.prisma.deliveryCompany.findUnique({
      where: { id: companyId },
      select: { manager: { select: { email: true } } },
    });
  }

  /** Proposition avec sa livraison (pour vérifier son état avant d'écrire). */
  findProposal(proposalId: string) {
    return this.prisma.missionProposal.findUnique({
      where: { id: proposalId },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        courierId: true,
        companyId: true,
        deliveryId: true,
        tourId: true
      },
    });
  }
}
