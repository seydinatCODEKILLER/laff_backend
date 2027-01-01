import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DeliveryStatus } from '../../generated/prisma/client.js';
import { CouriersRepository } from '../couriers/couriers.repository.js';
import { DeliveriesRepository } from './deliveries.repository.js';
import { canTransition } from './delivery-status.js';
import { AUDIT_EVENT } from '../../common/events/audit-event.js';
import { ToursRepository } from '../tours/tours.repository.js';
import { ToursService } from '../tours/tours.service.js';
import { TourPickupDto } from './dto/tracking.dto.js';

@Injectable()
export class TrackingService {
  constructor(
    private readonly deliveries: DeliveriesRepository,
    private readonly couriers: CouriersRepository,
    private readonly toursRepository: ToursRepository,
    private readonly tours: ToursService,
    private readonly config: ConfigService,
    private readonly events: EventEmitter2,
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
    const updated = await this.deliveries.changeStatus(
      id,
      delivery.status,
      to,
      userId,
      note,
      extra,
    );
    // La livraison peut appartenir à une tournée : sa progression suit.
    await this.tours.syncTourProgress(id);
    if (to === 'DELIVERED')
      this.events.emit('delivery.delivered', { deliveryId: id });
    if (to === 'INCIDENT') {
      this.events.emit('delivery.incident', { deliveryId: id });
      this.events.emit(AUDIT_EVENT, {
        action: 'DELIVERY_INCIDENT',
        actorId: userId,
        targetType: 'DELIVERY',
        targetId: id,
        description: `Incident signalé sur la livraison ${delivery.reference}`,
        ...(note && { metadata: { note } }),
      });
    }
    return updated;
  }

  /**
   * Collecte groupée d'une tournée : le livreur récupère tous les colis
   * restants au point de collecte. Les arrêts déjà avancés sont ignorés ;
   * si une livraison est payée par la boutique, l'encaissement se confirme
   * une seule fois pour l'ensemble.
   */
  async courierPickupTour(userId: string, tourId: string, dto: TourPickupDto) {
    const courier = await this.couriers.findByUserId(userId);
    if (!courier || courier.status === 'SUSPENDED')
      throw new ForbiddenException();

    const tour = await this.toursRepository.findForCourier(tourId, courier.id);
    if (!tour) throw new NotFoundException('Tournée introuvable');
    if (tour.status !== 'PLANNED' && tour.status !== 'IN_PROGRESS')
      throw new ConflictException(
        'Cette tournée ne peut plus être collectée : annulée ou terminée',
      );
    if (tour.deliveries.length === 0)
      throw new ConflictException('Tous les arrêts sont déjà collectés');

    const cashDue = tour.deliveries.some((stop) => stop.cashPayer === 'SHOP');
    const totalDue = tour.deliveries
      .filter((stop) => stop.cashPayer === 'SHOP')
      .reduce((sum, stop) => sum + stop.price, 0);
    if (cashDue && !dto.cashCollected) {
      throw new BadRequestException(
        `Confirmez l'encaissement de ${totalDue} FCFA auprès de la boutique`,
      );
    }

    const collected = await this.toursRepository.pickupAllStops(tourId, userId);
    // Au moins un arrêt avance : la tournée passe « en cours ».
    await this.toursRepository.syncStatus(
      tourId,
      ['PLANNED', 'IN_PROGRESS'],
      'IN_PROGRESS',
    );
    return { tourId, collected };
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
    const updated = await this.deliveries.changeStatus(
      id,
      delivery.status,
      to,
      adminId,
      note,
      extra,
    );
    // Une annulation ou une reprise d'arrêt fait avancer la tournée aussi.
    await this.tours.syncTourProgress(id);
    if (to === 'CANCELLED') {
      this.events.emit('delivery.cancelled', { deliveryId: id });
      this.events.emit(AUDIT_EVENT, {
        action: 'DELIVERY_CANCELLED',
        actorId: adminId,
        targetType: 'DELIVERY',
        targetId: id,
        description: `Livraison ${delivery.reference} annulée par un administrateur`,
        ...(note && { metadata: { note } }),
      });
    }
    return updated;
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
    if (delivery?.deliveryCode !== code) {
      throw new BadRequestException('Code incorrect');
    }
  }
}
