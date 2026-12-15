import { Injectable, NotFoundException } from '@nestjs/common';
import { Paginated } from '../../common/responses/paginated.js';
import { CouriersRepository } from '../couriers/couriers.repository.js';
import { DeliveriesRepository } from './deliveries.repository.js';
import { HistoryDto, PeriodDto } from './dto/history.dto.js';

@Injectable()
export class CourierHistoryService {
  constructor(
    private readonly deliveries: DeliveriesRepository,
    private readonly couriers: CouriersRepository,
  ) {}

  async history(userId: string, { page, limit }: HistoryDto) {
    const { id } = await this.getCourier(userId);
    const [items, total] = await this.deliveries.findHistory(id, page, limit);
    return new Paginated(items, { page, limit, total });
  }

  async earnings(userId: string, { from, to }: PeriodDto) {
    const { id } = await this.getCourier(userId);
    const end = to
      ? new Date(new Date(to).getTime() + 24 * 60 * 60 * 1000)
      : undefined;
    const [delivered, { _sum }] = await this.deliveries.sumEarnings(
      id,
      from ? new Date(from) : undefined,
      end,
    );
    const collected = _sum.price ?? 0;
    const earnings = _sum.courierEarning ?? 0;

    return {
      deliveredCount: delivered,
      earnings,
      cashCollected: collected,
      commissionDue: collected - earnings,
      currency: 'XOF',
    };
  }

  private async getCourier(userId: string) {
    const courier = await this.couriers.findByUserId(userId);
    if (!courier) throw new NotFoundException('Profil livreur introuvable');
    return courier;
  }
}
