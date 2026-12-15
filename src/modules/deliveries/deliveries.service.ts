import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { Paginated } from '../../common/responses/paginated.js';
import { DeliveryStatus, TimeSlot } from '../../generated/prisma/client.js';
import { PricingService } from '../pricing/pricing.service.js';
import { PickupPointsRepository } from '../shops/pickup-points.repository.js';
import { ShopsRepository } from '../shops/shops.repository.js';
import { DeliveriesRepository } from './deliveries.repository.js';
import { canTransition } from './delivery-status.js';
import { CreateDeliveryDto, ListDeliveriesDto } from './dto/delivery.dto.js';

const SLOT_END: Record<TimeSlot, string> = {
  MORNING: '12',
  AFTERNOON: '16',
  EVENING: '20',
};

@Injectable()
export class DeliveriesService {
  constructor(
    private readonly deliveries: DeliveriesRepository,
    private readonly shops: ShopsRepository,
    private readonly points: PickupPointsRepository,
    private readonly pricing: PricingService,
  ) {}

  async create(
    shopId: string,
    userId: string,
    dto: CreateDeliveryDto,
    idempotencyKey?: string,
  ) {
    if (idempotencyKey) {
      const existing = await this.deliveries.findByKey(shopId, idempotencyKey);
      if (existing) throw new ConflictException('Livraison déjà existante');
    }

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

    const { destinationZoneId, scheduledDate, slot, ...data } = dto;
    const economy = dto.mode === 'ECONOMY';
    if (
      economy &&
      new Date(`${scheduledDate}T${SLOT_END[slot!]}:00:00Z`) <= new Date()
    ) {
      throw new BadRequestException('Ce créneau est déjà passé');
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
    return this.changeStatus(shopId, userId, id, 'CONFIRMED');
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
    return this.changeStatus(shopId, userId, id, 'CANCELLED', reason);
  }
}
