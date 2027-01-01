import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma, TimeSlot, TourStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Champs d'un arrêt utiles à la validation et à l'estimation d'une tournée. */
const STOP_SELECT = {
  id: true,
  reference: true,
  recipientName: true,
  recipientPhone: true,
  dropoffAddress: true,
  latitude: true,
  longitude: true,
  parcelSize: true,
  price: true,
  status: true,
  mode: true,
  pickupPointId: true,
  scheduledDate: true,
  slot: true,
  tourId: true,
  fromZoneId: true,
  fromZone: { select: { name: true } },
  toZone: { select: { name: true } },
  createdAt: true,
  cashPayer: true,
  toZoneId: true,
} as const;

/** Champs d'un arrêt pour l'exécution : tout ce qu'il faut agir dessus. */
const EXECUTION_STOP_SELECT = {
  id: true,
  reference: true,
  status: true,
  recipientName: true,
  recipientPhone: true,
  dropoffAddress: true,
  latitude: true,
  longitude: true,
  pickupAddress: true,
  pickupLatitude: true,
  pickupLongitude: true,
  parcelDescription: true,
  parcelSize: true,
  instructions: true,
  mode: true,
  scheduledDate: true,
  slot: true,
  price: true,
  cashPayer: true,
  createdAt: true,
  tourStopOrder: true,
} as const;

/** Socle commun des vues d'exécution (livreur et entreprise). */
const EXECUTION_TOUR_SELECT = {
  id: true,
  reference: true,
  status: true,
  scheduledDate: true,
  slot: true,
  distanceMeters: true,
  durationMinutes: true,
  pickupPoint: {
    select: {
      id: true,
      label: true,
      address: true,
      latitude: true,
      longitude: true,
      shop: { select: { name: true } },
    },
  },
  deliveries: {
    orderBy: { tourStopOrder: 'asc' },
    select: EXECUTION_STOP_SELECT,
  },
} as const;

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

  /** Tous les points de collecte géolocalisés : sélection du formulaire admin. */
  listPickupPoints() {
    return this.prisma.pickupPoint.findMany({
      orderBy: { label: 'asc' },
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

  /** Livraisons candidates par ids (validation d'une création de tournée). */
  findDeliveriesByIds(ids: string[]) {
    return this.prisma.delivery.findMany({
      where: { id: { in: ids } },
      select: STOP_SELECT,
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
      select: STOP_SELECT,
    });
  }

  /** Tournée avec ses arrêts ordonnés et son point de collecte. */
  findWithStops(id: string) {
    return this.prisma.tour.findUnique({
      where: { id },
      select: {
        id: true,
        reference: true,
        status: true,
        scheduledDate: true,
        slot: true,
        distanceMeters: true,
        durationMinutes: true,
        courierId: true,
        createdAt: true,
        pickupPoint: {
          select: {
            id: true,
            label: true,
            address: true,
            latitude: true,
            longitude: true,
            shop: { select: { id: true, name: true } },
          },
        },
        courier: {
          select: {
            id: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        deliveries: { orderBy: { tourStopOrder: 'asc' }, select: STOP_SELECT },
      },
    });
  }

  /** Une proposition de tournée est-elle en attente ? (garde d'édition) */
  findPendingProposal(tourId: string) {
    return this.prisma.missionProposal.findFirst({
      where: {
        tourId,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
  }

  findMany(
    where: Prisma.TourWhereInput,
    page: number,
    limit: number,
  ): Promise<unknown> {
    return this.prisma.$transaction([
      this.prisma.tour.findMany({
        where,
        orderBy: [{ scheduledDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          reference: true,
          status: true,
          scheduledDate: true,
          slot: true,
          distanceMeters: true,
          durationMinutes: true,
          createdAt: true,
          pickupPoint: {
            select: { label: true, shop: { select: { name: true } } },
          },
          courier: {
            select: { user: { select: { firstName: true, lastName: true } } },
          },
          _count: { select: { deliveries: true } },
        },
      }),
      this.prisma.tour.count({ where }),
    ]);
  }

  /** Crée la tournée et réserve ses livraisons (déjà validées par le service). */
  async create(input: {
    reference: string;
    pickupPointId: string;
    scheduledDate: Date;
    slot: TimeSlot;
    createdById: string;
    distanceMeters: number;
    durationMinutes: number;
    deliveryIds: string[];
  }) {
    return this.prisma.$transaction(async (tx) => {
      const tour = await tx.tour.create({
        data: {
          reference: input.reference,
          pickupPointId: input.pickupPointId,
          scheduledDate: input.scheduledDate,
          slot: input.slot,
          createdById: input.createdById,
          distanceMeters: input.distanceMeters,
          durationMinutes: input.durationMinutes,
        },
      });
      for (const [index, id] of input.deliveryIds.entries()) {
        // La réservation échoue si la livraison a bougé entre-temps.
        const { count } = await tx.delivery.updateMany({
          where: { id, tourId: null, status: 'CONFIRMED' },
          data: { tourId: tour.id, tourStopOrder: index + 1 },
        });
        if (count === 0) {
          throw new ConflictException(
            "Une livraison a changé d'état ou rejoint une autre tournée : rechargez les suggestions",
          );
        }
      }
      return tour;
    });
  }

  /** Applique un nouvel ordre et les estimations recalculées. */
  async reorder(
    tourId: string,
    deliveryIds: string[],
    distanceMeters: number,
    durationMinutes: number,
  ) {
    await this.prisma.$transaction(async (tx) => {
      for (const [index, id] of deliveryIds.entries()) {
        await tx.delivery.updateMany({
          where: { id, tourId },
          data: { tourStopOrder: index + 1 },
        });
      }
      await tx.tour.update({
        where: { id: tourId, status: 'DRAFT' },
        data: { distanceMeters, durationMinutes },
      });
    });
    return this.findWithStops(tourId);
  }

  /**
   * Retire un arrêt : la livraison retrouve le flux individuel, les arrêts
   * restants sont renumérotés et les estimations mises à jour.
   */
  async removeStop(
    tourId: string,
    deliveryId: string,
    remainingIds: string[],
    distanceMeters: number,
    durationMinutes: number,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.delivery.updateMany({
        where: { id: deliveryId, tourId },
        data: { tourId: null, tourStopOrder: null },
      });
      if (count === 0)
        throw new ConflictException('Arrêt déjà retiré de cette tournée');
      for (const [index, id] of remainingIds.entries()) {
        await tx.delivery.update({
          where: { id, tourId },
          data: { tourStopOrder: index + 1 },
        });
      }
      await tx.tour.update({
        where: { id: tourId, status: 'DRAFT' },
        data: { distanceMeters, durationMinutes },
      });
    });
    return this.findWithStops(tourId);
  }

  /** Annule la tournée et libère toutes ses livraisons. */
  async cancel(tourId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.delivery.updateMany({
        where: { tourId },
        data: { tourId: null, tourStopOrder: null },
      });
      await tx.tour.update({
        where: { id: tourId, status: 'DRAFT' },
        data: { status: TourStatus.CANCELLED },
      });
    });
  }

  /** Entreprise gérée par ce gestionnaire : garde d'accès aux vues. */
  findManagedCompany(companyId: string, managerId: string) {
    return this.prisma.deliveryCompany.findFirst({
      where: { id: companyId, managerId },
      select: { id: true, name: true },
    });
  }

  /** Tournées actives du livreur connecté, arrêts ordonnés et actionnables. */
  findActiveForCourier(userId: string) {
    return this.prisma.tour.findMany({
      where: {
        status: { in: ['PLANNED', 'IN_PROGRESS'] },
        courier: { userId },
      },
      orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
      select: EXECUTION_TOUR_SELECT,
    });
  }

  /** Tournées actives des livreurs d'une entreprise, avec leur exécutant. */
  findActiveForCompany(companyId: string) {
    return this.prisma.tour.findMany({
      where: {
        status: { in: ['PLANNED', 'IN_PROGRESS'] },
        courier: { companyId },
      },
      orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
      select: {
        ...EXECUTION_TOUR_SELECT,
        courier: {
          select: {
            id: true,
            user: { select: { firstName: true, lastName: true, phone: true } },
          },
        },
      },
    });
  }

  /** Tournée d'un livreur précis, pour la collecte groupée (garde d'accès). */
  findForCourier(tourId: string, courierId: string) {
    return this.prisma.tour.findFirst({
      where: { id: tourId, courierId },
      select: {
        id: true,
        reference: true,
        status: true,
        deliveries: {
          orderBy: { tourStopOrder: 'asc' },
          where: { status: 'ASSIGNED' },
          select: { id: true, reference: true, cashPayer: true, price: true },
        },
      },
    });
  }

  /**
   * Collecte groupée : tous les arrêts encore « attribués » passent à
   * « collectés » en une transaction, avec leur historique. Le paiement
   * en espèces par la boutique est enregistré arrêt par arrêt.
   */
  async pickupAllStops(tourId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const stops = await tx.delivery.findMany({
        where: { tourId, status: 'ASSIGNED' },
        orderBy: { tourStopOrder: 'asc' },
        select: { id: true, cashPayer: true },
      });
      for (const stop of stops) {
        await tx.delivery
          .update({
            where: { id: stop.id, status: 'ASSIGNED' },
            data: {
              status: 'PICKED_UP',
              pickedUpAt: new Date(),
              ...(stop.cashPayer === 'SHOP' && { paidAt: new Date() }),
            },
          })
          .catch((error: unknown) => {
            if (
              error instanceof Prisma.PrismaClientKnownRequestError &&
              error.code === 'P2025'
            ) {
              throw new ConflictException(
                "Un arrêt a changé d'état entre-temps, rechargez la tournée",
              );
            }
            throw error;
          });
        await tx.deliveryStatusHistory.create({
          data: {
            deliveryId: stop.id,
            status: 'PICKED_UP',
            changedById: userId,
          },
        });
      }
      return stops.length;
    });
  }

  /** Transition de statut gardée : n'écrit que depuis les statuts attendus. */
  async syncStatus(tourId: string, from: TourStatus[], to: TourStatus) {
    const { count } = await this.prisma.tour.updateMany({
      where: { id: tourId, status: { in: from } },
      data: { status: to },
    });
    return count === 1;
  }

  /** Tournée d'appartenance d'une livraison, si elle en a une. */
  findTourIdOfDelivery(deliveryId: string) {
    return this.prisma.delivery.findUnique({
      where: { id: deliveryId },
      select: { tourId: true },
    });
  }
}
