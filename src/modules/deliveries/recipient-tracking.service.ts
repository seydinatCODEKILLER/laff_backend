import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ZonesService } from '../pricing/zones.service.js';
import { DeliveriesRepository } from './deliveries.repository.js';
import {
  SLOT_EDITABLE_STATUSES,
  offeredSlotWindows,
  slotEndDate,
} from './delivery-status.js';
import { UpdateRecipientSlotDto } from './dto/recipient.dto.js';

/**
 * Suivi public du destinataire, accessible par un jeton non devinable
 * transmis par la boutique (lien de suivi). Aucune authentification :
 * le jeton est la preuve d'accès, et les données exposées sont limitées.
 */
@Injectable()
export class RecipientTrackingService {
  constructor(
    private readonly deliveries: DeliveriesRepository,
    private readonly zoneSlots: ZonesService,
  ) {}

  async findByToken(token: string) {
    const delivery = await this.deliveries.findByTrackingToken(token);
    if (!delivery) throw new NotFoundException('Livraison introuvable');
    return delivery;
  }

  async changeSlot(token: string, dto: UpdateRecipientSlotDto) {
    const delivery = await this.deliveries.findByTrackingToken(token);
    if (!delivery) throw new NotFoundException('Livraison introuvable');

    if (delivery.mode !== 'ECONOMY')
      throw new BadRequestException(
        'Seules les livraisons planifiées (mode économique) ont un créneau modifiable',
      );

    if (!SLOT_EDITABLE_STATUSES.includes(delivery.status))
      throw new ConflictException(
        "Créneau modifiable uniquement avant l'attribution du livreur — contactez la boutique",
      );

    const configs = await this.zoneSlots.configsByZone([delivery.toZoneId]);
    const offered = offeredSlotWindows(configs.get(delivery.toZoneId)).find(
      (entry) => entry.slot === dto.slot,
    );
    if (!offered)
      throw new BadRequestException(
        "Ce créneau n'est pas proposé pour la zone de destination",
      );
    if (slotEndDate(dto.scheduledDate, offered.window) <= new Date())
      throw new BadRequestException('Ce créneau est déjà passé');

    return this.deliveries.updateSlotByToken(
      token,
      new Date(dto.scheduledDate),
      dto.slot,
    );
  }
}
