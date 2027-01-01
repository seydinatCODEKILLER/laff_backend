import { Injectable } from '@nestjs/common';
import { TimeSlot } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class ToursRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Point de collecte avec sa boutique (contexte administrateur). */
  findPickupPoint(id: string) {
    return this.prisma.pickupPoint.findUnique({
      where: { id },
      select: {
        id: true,
        label: true,
        address: true,
        latitude: true,
        longitude: true,
        shop: { select: { name: true } },
      },
    });
  }

  /**
   * Bassin du moteur : livraisons économiques confirmées de ce jour,
   * créneau et point de collecte, hors tournées, géolocalisées.
   * (La comparaison de date se fait par plage : plus robuste qu'une
   * égalité stricte sur une colonne DATE via l'adaptateur pg.)
   */
  findGroupableDeliveries(pickupPointId: string, day: Date, slot: TimeSlot) {
    const dayEnd = new Date(day.getTime() + 24 * 60 * 60 * 1000);
    return this.prisma.delivery.findMany({
      where: {
        pickupPointId,
        mode: 'ECONOMY',
        status: 'CONFIRMED',
        tourId: null,
        slot,
        scheduledDate: { gte: day, lt: dayEnd },
        latitude: { not: null },
        longitude: { not: null },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        reference: true,
        recipientName: true,
        dropoffAddress: true,
        latitude: true,
        longitude: true,
        parcelSize: true,
        createdAt: true,
      },
    });
  }
}