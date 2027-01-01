import { Injectable } from '@nestjs/common';
import {
  DeliveryStatus,
  Prisma,
  TimeSlot,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Livraisons destinataires de l'espace client. Le rattachement se fait
 * par le numéro de téléphone : recipientPhone = phone du compte, dans
 * le même format (+2217XXXXXXXX) — c'est la preuve d'appartenance.
 *
 * Les sélections sont volontairement restreintes : ni jeton de suivi,
 * ni coordonnées GPS, ni coûts internes. Le code de réception n'apparaît
 * que dans le détail, jamais dans la liste.
 */
@Injectable()
export class ClientsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Numéro de téléphone du compte (le garde JWT garantit son existence). */
  findPhone(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true },
    });
  }

  findDeliveries(
    phone: string,
    status: DeliveryStatus | undefined,
    page: number,
    limit: number,
  ) {
    const where: Prisma.DeliveryWhereInput = {
      recipientPhone: phone,
      ...(status && { status }),
    };
    return this.prisma.$transaction([
      this.prisma.delivery.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          reference: true,
          status: true,
          mode: true,
          scheduledDate: true,
          slot: true,
          price: true,
          createdAt: true,
          deliveredAt: true,
          recipientName: true,
          dropoffAddress: true,
          shop: { select: { name: true } },
          fromZone: { select: { name: true } },
          toZone: { select: { name: true } },
        },
      }),
      this.prisma.delivery.count({ where }),
    ]);
  }

  /** Détail d'une livraison adressée à ce numéro, null sinon. */
  findDelivery(id: string, phone: string) {
    return this.prisma.delivery.findFirst({
      where: { id, recipientPhone: phone },
      select: {
        id: true,
        reference: true,
        status: true,
        mode: true,
        scheduledDate: true,
        slot: true,
        toZoneId: true,
        price: true,
        createdAt: true,
        deliveredAt: true,
        recipientName: true,
        dropoffAddress: true,
        parcelDescription: true,
        parcelSize: true,
        cashPayer: true,
        paidAt: true,
        deliveryCode: true,
        shop: { select: { name: true, phone: true } },
        fromZone: { select: { name: true } },
        toZone: { select: { name: true } },
        history: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, status: true, createdAt: true, note: true },
        },
      },
    });
  }

  /** Replanification d'un créneau (la livraison appartient déjà au client). */
  updateSlot(id: string, scheduledDate: Date, slot: TimeSlot) {
    return this.prisma.delivery.update({
      where: { id },
      data: { scheduledDate, slot },
      select: {
        reference: true,
        status: true,
        mode: true,
        scheduledDate: true,
        slot: true,
      },
    });
  }
}
