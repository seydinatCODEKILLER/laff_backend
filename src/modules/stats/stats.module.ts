import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Roles } from '../auth/decorators/auth.decorators.js';

@Injectable()
class StatsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async collect() {
    const [byStatus, price, couriers, companies, duration] = await Promise.all([
      this.prisma.delivery.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.delivery.aggregate({
        where: { status: 'DELIVERED' },
        _avg: { price: true },
      }),
      this.prisma.courier.count({
        where: { status: 'APPROVED', isAvailable: true },
      }),
      this.prisma.deliveryCompany.count({ where: { status: 'APPROVED' } }),
      this.prisma.$queryRaw<{ minutes: number | null }[]>`
        SELECT AVG(EXTRACT(EPOCH FROM (d."createdAt" - p."createdAt")) / 60)::float AS minutes
        FROM "DeliveryStatusHistory" d
        JOIN "DeliveryStatusHistory" p ON p."deliveryId" = d."deliveryId" AND p.status = 'PICKED_UP'
        WHERE d.status = 'DELIVERED'`,
    ]);
    return { byStatus, price, couriers, companies, duration };
  }
}

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/stats')
class StatsController {
  constructor(private readonly stats: StatsRepository) {}

  @Get()
  async get() {
    const { byStatus, price, couriers, companies, duration } =
      await this.stats.collect();
    const counts = Object.fromEntries(
      byStatus.map((s) => [s.status, s._count._all]),
    );
    const total = byStatus.reduce((sum, s) => sum + s._count._all, 0);
    const delivered = counts.DELIVERED ?? 0;
    const cancelled = counts.CANCELLED ?? 0;

    return {
      totalDeliveries: total,
      byStatus: counts,
      successRate:
        delivered + cancelled ? delivered / (delivered + cancelled) : null,
      cancellationRate: total ? cancelled / total : null,
      averagePrice: price._avg.price,
      averageDeliveryMinutes: duration[0]?.minutes ?? null,
      availableCouriers: couriers,
      approvedCompanies: companies,
    };
  }
}

@Module({ controllers: [StatsController], providers: [StatsRepository] })
export class StatsModule {}
