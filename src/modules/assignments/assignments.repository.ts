import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DeliveriesRepository } from '../deliveries/deliveries.repository.js';

@Injectable()
export class AssignmentsRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly deliveries: DeliveriesRepository,
  ) {}

  create(data: Prisma.MissionProposalUncheckedCreateInput) {
    return this.prisma.missionProposal.create({ data });
  }

  findOnePending(where: Prisma.MissionProposalWhereInput) {
    return this.prisma.missionProposal.findFirst({
      where: { ...where, status: 'PENDING', expiresAt: { gt: new Date() } },
    });
  }

  findPending(where: Prisma.MissionProposalWhereInput) {
    return this.prisma.missionProposal.findMany({
      where: {
        ...where,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
        // Livraison encore attribuable, ou tournée encore en brouillon.
        OR: [
          { delivery: { status: 'CONFIRMED' } },
          { tour: { status: 'DRAFT' } },
        ],
      },
      select: {
        id: true,
        createdAt: true,
        expiresAt: true,
        delivery: {
          select: {
            reference: true,
            pickupAddress: true,
            pickupLatitude: true,
            pickupLongitude: true,
            parcelSize: true,
            mode: true,
            scheduledDate: true,
            slot: true,
            price: true,
            fromZone: { select: { name: true } },
            toZone: { select: { name: true } },
          },
        },
        tour: {
          select: {
            reference: true,
            scheduledDate: true,
            slot: true,
            distanceMeters: true,
            durationMinutes: true,
            pickupPoint: { select: { address: true, label: true } },
            deliveries: {
              orderBy: { tourStopOrder: 'asc' },
              select: {
                reference: true,
                recipientName: true,
                dropoffAddress: true,
                parcelSize: true,
                price: true,
              },
            },
          },
        },
      },
    });
  }

  reject(id: string) {
    return this.prisma.missionProposal.update({
      where: { id, status: 'PENDING' },
      data: { status: 'REJECTED', respondedAt: new Date() },
    });
  }

  async expirePending() {
    const expired = await this.prisma.missionProposal.findMany({
      where: { status: 'PENDING', expiresAt: { lte: new Date() } },
      select: { id: true },
    });
    if (expired.length === 0) return [];
    await this.prisma.missionProposal.updateMany({
      where: { id: { in: expired.map((p) => p.id) }, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
    return expired;
  }

  accept(id: string, deliveryId: string, courierId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.missionProposal.update({
        where: { id, status: 'PENDING', expiresAt: { gt: new Date() } },
        data: { status: 'ACCEPTED', respondedAt: new Date() },
      });
      await this.deliveries.assign(tx, deliveryId, courierId, userId);
    });
  }

  /**
   * Acceptation d'une tournée : la proposition passe à ACCEPTED, chaque
   * livraison du circuit est attribuée au livreur dans l'ordre des arrêts,
   * puis la tournée devient PLANNED. Tout échoue ou réussit ensemble.
   */
  acceptTour(id: string, tourId: string, courierId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.missionProposal.update({
        where: { id, status: 'PENDING', expiresAt: { gt: new Date() } },
        data: { status: 'ACCEPTED', respondedAt: new Date() },
      });
      const stops = await tx.delivery.findMany({
        where: { tourId },
        orderBy: { tourStopOrder: 'asc' },
        select: { id: true },
      });
      for (const stop of stops) {
        await this.deliveries.assign(tx, stop.id, courierId, userId);
      }
      await tx.tour
        .update({
          where: { id: tourId, status: 'DRAFT' },
          data: { status: 'PLANNED', courierId },
        })
        .catch((error: unknown) => {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2025'
          ) {
            throw new ConflictException(
              "Cette tournée n'est plus disponible (modifiée ou annulée)",
            );
          }
          throw error;
        });
      return stops.map((stop) => stop.id);
    });
  }
}
