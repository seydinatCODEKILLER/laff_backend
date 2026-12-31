import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AUDIT_EVENT } from '../../common/events/audit-event.js';
import { QuoteDto, SaveTariffDto } from './dto/pricing.dto.js';
import { TariffsRepository } from './tariffs.repository.js';

@Injectable()
export class PricingService {
  constructor(
    private readonly tariffs: TariffsRepository,
    private readonly events: EventEmitter2,
  ) {}

  findAll() {
    return this.tariffs.findAll();
  }

  async quote({ fromZoneId, toZoneId }: QuoteDto) {
    const [a, b] = [fromZoneId, toZoneId].sort();
    const tariff = await this.tariffs.findByPair(a, b);
    if (!tariff?.zoneA.isActive || !tariff.zoneB.isActive) {
      throw new NotFoundException('Aucun tarif pour ce trajet');
    }
    return {
      standard: tariff.standardPrice,
      economy: tariff.economyPrice,
      currency: 'XOF',
    };
  }

  async save(
    { fromZoneId, toZoneId, standardPrice, economyPrice }: SaveTariffDto,
    adminId: string,
  ) {
    if (economyPrice > standardPrice) {
      throw new BadRequestException(
        'Le tarif économique dépasse le tarif classique',
      );
    }
    const [a, b] = [fromZoneId, toZoneId].sort();
    const tariff = await this.tariffs.save(a, b, standardPrice, economyPrice);
    this.events.emit(AUDIT_EVENT, {
      action: 'TARIFF_SAVED',
      actorId: adminId,
      targetType: 'TARIFF',
      targetId: tariff.id,
      description: `Tarif ${tariff.zoneA.name} ↔ ${tariff.zoneB.name} enregistré : ${standardPrice} / ${economyPrice} FCFA`,
      metadata: { standardPrice, economyPrice },
    });
    return tariff;
  }
}
