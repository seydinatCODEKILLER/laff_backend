import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomBytes, randomInt } from 'node:crypto';
import { Paginated } from '../../common/responses/paginated.js';
import { DeliveryStatus } from '../../generated/prisma/client.js';
import { PricingService } from '../pricing/pricing.service.js';
import { PickupPointsRepository } from '../shops/pickup-points.repository.js';
import { ShopsRepository } from '../shops/shops.repository.js';
import { DeliveriesRepository } from './deliveries.repository.js';
import {
  canTransition,
  offeredSlotWindows,
  slotEndDate,
} from './delivery-status.js';
import { CreateDeliveryDto, ListDeliveriesDto } from './dto/delivery.dto.js';
import { AUDIT_EVENT } from '../../common/events/audit-event.js';
import { ZonesService } from '../pricing/zones.service.js';

@Injectable()
export class DeliveriesService {
  constructor(
    private readonly deliveries: DeliveriesRepository,
    private readonly shops: ShopsRepository,
    private readonly points: PickupPointsRepository,
    private readonly pricing: PricingService,
    private readonly zoneSlots: ZonesService,
    private readonly events: EventEmitter2,
  ) {}

  async create(
    shopId: string,
    userId: string,
    dto: CreateDeliveryDto,
    idempotencyKey?: string,
  ) {
    const shop = await this.getShop(shopId, userId);
    if (shop.status !== 'APPROVED')
      throw new ForbiddenException('Boutique non validée');

    if (idempotencyKey) {
      const existing = await this.deliveries.findByKey(shopId, idempotencyKey);
      if (existing) return existing;
    }

    const point = await this.points.findOne(dto.pickupPointId, shopId);
    if (!point?.zoneId)
      throw new BadRequestException('Point de collecte invalide ou sans zone');
    if (point.latitude == null || point.longitude == null)
      throw new BadRequestException(
        "Ce point de collecte n'a pas de coordonnées GPS : mettez-le à jour pour que le livreur puisse naviguer jusqu'à lui",
      );

    const { destinationZoneId, scheduledDate, slot, ...data } = dto;
    const economy = dto.mode === 'ECONOMY';
    if (economy) {
      const configs = await this.zoneSlots.configsByZone([destinationZoneId]);
      const offered = offeredSlotWindows(configs.get(destinationZoneId)).find(
        (entry) => entry.slot === slot,
      );
      if (!offered)
        throw new BadRequestException(
          "Ce créneau n'est pas proposé pour la zone de destination",
        );
      if (slotEndDate(scheduledDate!, offered.window) <= new Date()) {
        throw new BadRequestException('Ce créneau est déjà passé');
      }
    }

    const quote = await this.pricing.quote({
      fromZoneId: point.zoneId,
      toZoneId: destinationZoneId,
    });

    return this.deliveries.create({
      ...data,
      reference: `LAF-${randomBytes(4).toString('hex').toUpperCase()}`,
      shopId,
      createdById: userId,
      pickupAddress: point.address,
      fromZoneId: point.zoneId,
      toZoneId: destinationZoneId,
      scheduledDate: economy ? new Date(scheduledDate!) : null,
      slot: economy ? slot : null,
      price: economy ? quote.economy : quote.standard,
      deliveryCode: String(randomInt(10_000)).padStart(4, '0'),
      idempotencyKey,
      pickupLatitude: point.latitude,
      pickupLongitude: point.longitude,
      trackingToken: randomBytes(16).toString('hex'),
    });
  }

  async findAll(
    shopId: string,
    userId: string,
    { page, limit, status }: ListDeliveriesDto,
  ) {
    await this.getShop(shopId, userId);
    const [items, total] = await this.deliveries.findMany(
      { shopId, status },
      page,
      limit,
    );
    return new Paginated(items, { page, limit, total });
  }

  async findAllForAdmin({ page, limit, status }: ListDeliveriesDto) {
    const [items, total] = await this.deliveries.findMany(
      { status },
      page,
      limit,
    );
    return new Paginated(items, { page, limit, total });
  }

  async findOne(shopId: string, userId: string, id: string) {
    await this.getShop(shopId, userId);
    const delivery = await this.deliveries.findOne(id, shopId);
    if (!delivery) throw new NotFoundException('Livraison introuvable');
    return delivery;
  }

  async changeStatus(
    shopId: string,
    userId: string,
    id: string,
    to: DeliveryStatus,
    note?: string,
  ) {
    const delivery = await this.findOne(shopId, userId, id);
    if (!canTransition(delivery.status, to)) {
      throw new ConflictException(
        `Changement impossible depuis le statut ${delivery.status}`,
      );
    }
    return this.deliveries.changeStatus(id, delivery.status, to, userId, note);
  }

  async confirm(shopId: string, userId: string, id: string) {
    const delivery = await this.findOne(shopId, userId, id);
    if (!['NEW', 'PENDING_CONFIRMATION'].includes(delivery.status)) {
      throw new ConflictException(
        'Cette livraison ne peut plus être confirmée',
      );
    }
    const confirmed = await this.changeStatus(shopId, userId, id, 'CONFIRMED');
    this.events.emit('delivery.confirmed', { deliveryId: id });
    return confirmed;
  }

  private async getShop(shopId: string, userId: string) {
    const shop = await this.shops.findAccessible(shopId, userId);
    if (!shop) throw new NotFoundException('Boutique introuvable');
    return shop;
  }

  async cancel(shopId: string, userId: string, id: string, reason: string) {
    const delivery = await this.findOne(shopId, userId, id);
    if (
      !['NEW', 'PENDING_CONFIRMATION', 'CONFIRMED', 'ASSIGNED'].includes(
        delivery.status,
      )
    ) {
      throw new ConflictException(
        'Contactez LAFF pour annuler cette livraison',
      );
    }
    const cancelled = await this.changeStatus(
      shopId,
      userId,
      id,
      'CANCELLED',
      reason,
    );
    this.events.emit('delivery.cancelled', { deliveryId: id });
    this.events.emit(AUDIT_EVENT, {
      action: 'DELIVERY_CANCELLED',
      actorId: userId,
      targetType: 'DELIVERY',
      targetId: id,
      description: `Livraison ${delivery.reference} annulée`,
      metadata: { reason },
    });
    return cancelled;
  }
}
