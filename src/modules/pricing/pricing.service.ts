import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QuoteDto, SaveTariffDto } from './dto/pricing.dto.js';
import { TariffsRepository } from './tariffs.repository.js';

@Injectable()
export class PricingService {
  constructor(private readonly tariffs: TariffsRepository) {}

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

  save({ fromZoneId, toZoneId, standardPrice, economyPrice }: SaveTariffDto) {
    if (economyPrice > standardPrice) {
      throw new BadRequestException(
        'Le tarif économique dépasse le tarif classique',
      );
    }
    const [a, b] = [fromZoneId, toZoneId].sort();
    return this.tariffs.save(a, b, standardPrice, economyPrice);
  }
}
