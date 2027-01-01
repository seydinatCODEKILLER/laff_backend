import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Module,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, Matches } from 'class-validator';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Roles } from '../auth/decorators/auth.decorators.js';

/** Période maximale d'une courbe : au-delà, la courbe n'apporte plus rien. */
const MAX_RANGE_DAYS = 366;
const DAY_MS = 24 * 60 * 60 * 1000;

class StatsQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Premier jour (UTC)',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Dernier jour inclus (UTC), aujourd’hui par défaut',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  to?: string;
}

interface Range {
  from: Date;
  /** Borne exclusive : le lendemain du dernier jour demandé. */
  until: Date;
  fromDay: string;
  toDay: string;
}

interface DailyRow {
  date: string;
  created: number;
  delivered: number;
}

@Injectable()
class StatsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async collect(range: Range | null) {
    const created = range
      ? { createdAt: { gte: range.from, lt: range.until } }
      : {};
    const inRange = (column: string) =>
      range
        ? Prisma.sql`AND ${Prisma.raw(column)} >= ${range.from} AND ${Prisma.raw(column)} < ${range.until}`
        : Prisma.empty;

    const [
      byStatus,
      price,
      couriers,
      companies,
      duration,
      backlog,
      daily,
      tours,
    ] = await Promise.all([
      this.prisma.delivery.groupBy({
        by: ['status'],
        where: created,
        _count: { _all: true },
      }),
      this.prisma.delivery.aggregate({
        where: { status: 'DELIVERED', ...created },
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
          WHERE d.status = 'DELIVERED' ${inRange('d."createdAt"')}`,
      // Le travail en attente ne dépend pas de la période affichée.
      this.prisma.delivery.groupBy({
        by: ['status'],
        where: { status: { in: ['CONFIRMED', 'INCIDENT'] } },
        _count: { _all: true },
      }),
      range ? this.daily(range) : Promise.resolve<DailyRow[]>([]),
      // Tournées (phase 2) : volume, achèvement et livraisons groupées.
      this.prisma.$transaction([
        this.prisma.tour.count({ where: created }),
        this.prisma.tour.count({ where: { status: 'COMPLETED', ...created } }),
        this.prisma.delivery.count({
          where: { tourId: { not: null }, ...created },
        }),
      ]),
    ]);
    return {
      byStatus,
      price,
      couriers,
      companies,
      duration,
      backlog,
      daily,
      tours,
    };
  }

  /** Une ligne par jour de la période, même les jours sans livraison. */
  private daily(range: Range) {
    return this.prisma.$queryRaw<DailyRow[]>`
      SELECT to_char(day.d, 'YYYY-MM-DD') AS date,
             COALESCE(c.n, 0)::int AS created,
             COALESCE(v.n, 0)::int AS delivered
      FROM generate_series(${range.fromDay}::date, ${range.toDay}::date, interval '1 day') AS day(d)
      LEFT JOIN (
        SELECT "createdAt"::date AS d, COUNT(*) AS n
        FROM "Delivery"
        WHERE "createdAt" >= ${range.from} AND "createdAt" < ${range.until}
        GROUP BY 1
      ) c ON c.d = day.d::date
      LEFT JOIN (
        SELECT "createdAt"::date AS d, COUNT(*) AS n
        FROM "DeliveryStatusHistory"
        WHERE status = 'DELIVERED' AND "createdAt" >= ${range.from} AND "createdAt" < ${range.until}
        GROUP BY 1
      ) v ON v.d = day.d::date
      ORDER BY day.d`;
  }
}

function parseRange(query: StatsQueryDto): Range | null {
  if (!query.from && !query.to) return null;
  const today = new Date().toISOString().slice(0, 10);
  const fromDay = query.from ?? query.to!;
  const toDay = query.to ?? today;
  const from = new Date(`${fromDay}T00:00:00Z`);
  const until = new Date(new Date(`${toDay}T00:00:00Z`).getTime() + DAY_MS);
  if (until <= from)
    throw new BadRequestException('La date de fin précède la date de début');
  if ((until.getTime() - from.getTime()) / DAY_MS > MAX_RANGE_DAYS)
    throw new BadRequestException(
      `La période ne peut pas dépasser ${MAX_RANGE_DAYS} jours`,
    );
  return { from, until, fromDay, toDay };
}

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/stats')
class StatsController {
  constructor(private readonly stats: StatsRepository) {}

  @Get()
  async get(@Query() query: StatsQueryDto) {
    const range = parseRange(query);
    const {
      byStatus,
      price,
      couriers,
      companies,
      duration,
      backlog,
      daily,
      tours,
    } = await this.stats.collect(range);
    const counts = Object.fromEntries(
      byStatus.map((s) => [s.status, s._count._all]),
    );
    const waiting = Object.fromEntries(
      backlog.map((s) => [s.status, s._count._all]),
    );
    const total = byStatus.reduce((sum, s) => sum + s._count._all, 0);
    const delivered = counts.DELIVERED ?? 0;
    const cancelled = counts.CANCELLED ?? 0;
    const [tourTotal, tourCompleted, groupedDeliveries] = tours;

    return {
      range: range ? { from: range.fromDay, to: range.toDay } : null,
      totalDeliveries: total,
      byStatus: counts,
      successRate:
        delivered + cancelled ? delivered / (delivered + cancelled) : null,
      cancellationRate: total ? cancelled / total : null,
      averagePrice: price._avg.price,
      averageDeliveryMinutes: duration[0]?.minutes ?? null,
      availableCouriers: couriers,
      approvedCompanies: companies,
      /** Tournées (phase 2) : volume, achèvement, part des livraisons groupées. */
      tours: {
        total: tourTotal,
        completed: tourCompleted,
        groupedDeliveries,
        groupedShare: total ? groupedDeliveries / total : null,
      },
      /** Travail en attente aujourd'hui, quelle que soit la période. */
      pending: {
        toAssign: waiting.CONFIRMED ?? 0,
        incidents: waiting.INCIDENT ?? 0,
      },
      daily,
    };
  }
}

@Module({ controllers: [StatsController], providers: [StatsRepository] })
export class StatsModule {}
