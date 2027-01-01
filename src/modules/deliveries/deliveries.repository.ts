import { ConflictException, Injectable } from '@nestjs/common';
import {
  DeliveryStatus,
  Prisma,
  TimeSlot,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class DeliveriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.DeliveryUncheckedCreateInput) {
    return this.prisma.delivery.create({
      data: {
        ...data,
        history: { create: { status: 'NEW', changedById: data.createdById } },
      },
    });
  }

  findMany(where: Prisma.DeliveryWhereInput, page: number, limit: number) {
    return this.prisma.$transaction([
      this.prisma.delivery.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.delivery.count({ where }),
    ]);
  }

  findOne(id: string, shopId: string) {
    return this.prisma.delivery.findFirst({
      where: { id, shopId },
      include: { history: { orderBy: { createdAt: 'asc' } } },
      omit: { deliveryCode: false },
    });
  }

  changeStatus(
    id: string,
    from: DeliveryStatus,
    to: DeliveryStatus,
    userId: string,
    note?: string,
    extra: Prisma.DeliveryUncheckedUpdateInput = {},
  ) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.delivery
        .update({
          where: { id, status: from },
          data: {
            ...extra,
            status: to,
            ...(to === 'CONFIRMED' && { courierId: null }),
          },
          omit: { deliveryCode: true },
        })
        .catch((error: unknown) => {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2025'
          ) {
            throw new ConflictException(
              'Livraison déjà modifiée par ailleurs, rechargez la page',
            );
          }
          throw error;
        });
      await tx.deliveryStatusHistory.create({
        data: { deliveryId: id, status: to, changedById: userId, note },
      });
      return delivery;
    });
  }

  findById(id: string) {
    return this.prisma.delivery.findUnique({ where: { id } });
  }

  findByCourier(courierId: string) {
    return this.prisma.delivery.findMany({
      where: {
        courierId,
        status: { in: ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'INCIDENT'] },
      },
      orderBy: { createdAt: 'asc' },
      omit: { deliveryCode: true },
    });
  }

  async assign(
    tx: Prisma.TransactionClient,
    id: string,
    courierId: string,
    userId: string,
  ) {
    await tx.delivery
      .update({
        where: { id, status: 'CONFIRMED' },
        data: { status: 'ASSIGNED', courierId },
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2025'
        ) {
          throw new ConflictException(
            "Cette livraison n'est plus attribuable (statut modifié ou annulée)",
          );
        }
        throw error;
      });
    await tx.deliveryStatusHistory.create({
      data: { deliveryId: id, status: 'ASSIGNED', changedById: userId },
    });
  }

  findDetails(id: string) {
    return this.prisma.delivery.findUnique({
      where: { id },
      include: { history: { orderBy: { createdAt: 'asc' } } },
    });
  }

  findByCompany(companyId: string) {
    return this.prisma.delivery.findMany({
      where: {
        courier: { companyId },
        proposals: { some: { companyId, status: 'ACCEPTED' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      omit: { deliveryCode: true },
    });
  }

  findCode(id: string) {
    return this.prisma.delivery.findUnique({
      where: { id },
      select: { deliveryCode: true },
    });
  }

  async useCodeAttempt(id: string) {
    const { count } = await this.prisma.delivery.updateMany({
      where: { id, codeAttempts: { lt: 5 } },
      data: { codeAttempts: { increment: 1 } },
    });
    return count === 1;
  }

  findHistory(courierId: string, page: number, limit: number) {
    const where: Prisma.DeliveryWhereInput = {
      courierId,
      status: { in: ['DELIVERED', 'CANCELLED'] },
    };
    return this.prisma.$transaction([
      this.prisma.delivery.findMany({
        where,
        select: {
          id: true,
          reference: true,
          status: true,
          price: true,
          courierEarning: true,
          createdAt: true,
          deliveredAt: true,
          fromZone: { select: { name: true } },
          toZone: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.delivery.count({ where }),
    ]);
  }

  sumEarnings(courierId: string, gte?: Date, lt?: Date) {
    const where: Prisma.DeliveryWhereInput = {
      courierId,
      status: 'DELIVERED',
      deliveredAt: { gte, lt },
    };
    return this.prisma.$transaction([
      this.prisma.delivery.count({ where }),
      this.prisma.delivery.aggregate({
        where: { ...where, payeeCompanyId: null },
        _sum: { price: true, courierEarning: true },
      }),
    ]);
  }

  findByKey(shopId: string, idempotencyKey: string) {
    return this.prisma.delivery.findFirst({
      where: { shopId, idempotencyKey },
    });
  }

  /** Suivi public du destinataire : données volontairement limitées. */
  findByTrackingToken(token: string) {
    return this.prisma.delivery.findFirst({
      where: { trackingToken: token },
      select: {
        id: true,
        reference: true,
        status: true,
        mode: true,
        scheduledDate: true,
        slot: true,
        deliveryCode: true,
        recipientName: true,
        dropoffAddress: true,
        fromZone: { select: { name: true } },
        toZone: { select: { name: true } },
        toZoneId: true,
        history: {
          orderBy: { createdAt: 'asc' },
          // Les notes internes ne sont pas destinées au destinataire.
          select: { status: true, createdAt: true },
        },
      },
    });
  }

  /** Modification du créneau par le destinataire (mode économique, avant attribution). */
  updateSlotByToken(token: string, scheduledDate: Date, slot: TimeSlot) {
    return this.prisma.delivery.update({
      where: { trackingToken: token },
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

  /** Candidates « créneau dépassé » : mode économique, non terminées, jamais alertées. */
  findOverdueEconomy() {
    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    return this.prisma.delivery.findMany({
      where: {
        mode: 'ECONOMY',
        slotOverdueAlertedAt: null,
        scheduledDate: { lte: todayUtc },
        status: {
          in: [
            'NEW',
            'PENDING_CONFIRMATION',
            'CONFIRMED',
            'ASSIGNED',
            'PICKED_UP',
            'IN_TRANSIT',
            'INCIDENT',
          ],
        },
      },
      select: {
        id: true,
        reference: true,
        scheduledDate: true,
        slot: true,
        toZoneId: true,
      },
    });
  }

  /** Marque une livraison comme « alerte créneau dépassé envoyée » (anti-spam). */
  markSlotOverdueAlerted(id: string) {
    return this.prisma.delivery.updateMany({
      where: { id, slotOverdueAlertedAt: null },
      data: { slotOverdueAlertedAt: new Date() },
    });
  }
}
