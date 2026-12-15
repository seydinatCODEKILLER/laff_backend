import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DeliveryStatus } from '../../generated/prisma/client.js';
import { CouriersRepository } from '../couriers/couriers.repository.js';
import { DeliveriesRepository } from './deliveries.repository.js';
import { canTransition } from './delivery-status.js';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class TrackingService {
  constructor(
    private readonly deliveries: DeliveriesRepository,
    private readonly couriers: CouriersRepository,
    private readonly config: ConfigService,
  ) {}

  async findDetails(id: string) {
    const delivery = await this.deliveries.findDetails(id);
    if (!delivery) throw new NotFoundException('Livraison introuvable');
    return delivery;
  }

  async courierUpdate(
    userId: string,
    id: string,
    to: DeliveryStatus,
    {
      note,
      code,
      cashCollected,
    }: { note?: string; code?: string; cashCollected?: boolean } = {},
  ) {
    const courier = await this.couriers.findByUserId(userId);
    if (!courier || courier.status === 'SUSPENDED')
      throw new ForbiddenException();
    const delivery = await this.findDetails(id);
    if (delivery.courierId !== courier.id)
      throw new NotFoundException('Livraison introuvable');
    this.checkTransition(delivery.status, to);

    const cashDue =
      (to === 'PICKED_UP' && delivery.cashPayer === 'SHOP') ||
      (to === 'DELIVERED' && delivery.cashPayer === 'RECIPIENT');
    if (cashDue && !cashCollected) {
      throw new BadRequestException(
        `Confirmez l'encaissement de ${delivery.price} FCFA`,
      );
    }
    if (to === 'DELIVERED') await this.checkCode(id, code);

    const extra: Record<string, unknown> = cashDue
      ? { paidAt: new Date() }
      : {};
    if (to === 'DELIVERED') {
      const commission = Number(
        this.config.getOrThrow('LAFF_COMMISSION_PERCENT'),
      );
      extra.deliveredAt = new Date();
      extra.courierEarning = Math.floor(
        (delivery.price * (100 - commission)) / 100,
      );
      extra.payeeCompanyId = courier.companyId;
    }
    if (to === 'PICKED_UP') extra.pickedUpAt = new Date();
    return this.deliveries.changeStatus(
      id,
      delivery.status,
      to,
      userId,
      note,
      extra,
    );
  }

  async adminUpdate(
    adminId: string,
    id: string,
    to: DeliveryStatus,
    note: string,
  ) {
    const delivery = await this.findDetails(id);
    this.checkTransition(delivery.status, to);

    const pickedUp = delivery.pickedUpAt !== null;
    if (to === 'ASSIGNED' && delivery.status !== 'INCIDENT') {
      throw new ConflictException('Utilisez la proposition de mission');
    }
    if (delivery.status === 'INCIDENT') {
      if (to === 'IN_TRANSIT' && !pickedUp) {
        throw new ConflictException(
          "Le colis n'a pas été collecté : reprenez à « attribuée » ou réattribuez",
        );
      }
      if ((to === 'ASSIGNED' || to === 'CONFIRMED') && pickedUp) {
        throw new ConflictException(
          'Le colis est déjà chez le livreur : reprenez le transport ou annulez',
        );
      }
    }
    const extra = to === 'IN_TRANSIT' ? { codeAttempts: 0 } : {};
    return this.deliveries.changeStatus(
      id,
      delivery.status,
      to,
      adminId,
      note,
      extra,
    );
  }

  private checkTransition(from: DeliveryStatus, to: DeliveryStatus) {
    if (!canTransition(from, to)) {
      throw new ConflictException(
        `Changement impossible depuis le statut ${from}`,
      );
    }
  }

  private async checkCode(id: string, code?: string) {
    if (!code) throw new BadRequestException('Code de réception requis');
    if (!(await this.deliveries.useCodeAttempt(id))) {
      throw new ForbiddenException("Trop d'essais : signalez un incident");
    }
    const delivery = await this.deliveries.findCode(id);
    if (delivery?.deliveryCode && delivery.deliveryCode !== code) {
      throw new BadRequestException('Code incorrect');
    }
  }
}
