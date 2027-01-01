import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Paginated } from '../../common/responses/paginated.js';
import {
  offeredSlotWindows,
  SLOT_EDITABLE_STATUSES,
  slotEndDate,
} from '../deliveries/delivery-status.js';
import { ClientsRepository } from './clients.repository.js';
import {
  ListClientDeliveriesDto,
  UpdateClientSlotDto,
} from './dto/client.dto.js';
import { ZonesService } from '../pricing/zones.service.js';

/**
 * Espace client : les livraisons adressées au numéro de téléphone du
 * compte. Le destinataire d'une livraison n'a pas besoin de compte pour
 * la suivre (lien public par jeton) ; mais s'il en a un, toutes ses
 * livraisons se regroupent ici automatiquement.
 */
@Injectable()
export class ClientsService {
  constructor(
    private readonly clients: ClientsRepository,
    private readonly zoneSlots: ZonesService,
  ) {}
  async findAll(
    userId: string,
    { page, limit, status }: ListClientDeliveriesDto,
  ) {
    const phone = await this.getPhone(userId);
    const [items, total] = await this.clients.findDeliveries(
      phone,
      status,
      page,
      limit,
    );
    return new Paginated(items, { page, limit, total });
  }

  async findOne(userId: string, id: string) {
    const phone = await this.getPhone(userId);
    const delivery = await this.clients.findDelivery(id, phone);
    if (!delivery) throw new NotFoundException('Livraison introuvable');
    return delivery;
  }

  /** Mêmes règles que le suivi public par jeton (delivery-status.ts). */
  async changeSlot(userId: string, id: string, dto: UpdateClientSlotDto) {
    const phone = await this.getPhone(userId);
    const delivery = await this.clients.findDelivery(id, phone);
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

    return this.clients.updateSlot(id, new Date(dto.scheduledDate), dto.slot);
  }

  private async getPhone(userId: string) {
    const user = await this.clients.findPhone(userId);
    if (!user) throw new NotFoundException('Compte introuvable');
    return user.phone;
  }
}
