import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Agrégats bruts de l'activité d'une entreprise partenaire.
 * Le façonnage (taux, moyennes, fusion par livreur) se fait dans
 * `CompaniesService.getStats`, testé unitairement.
 */
@Injectable()
export class CompanyStatsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Une livraison « appartient » à l'entreprise si son livreur en fait
   *  partie et qu'une proposition a été acceptée par elle — la même règle
   *  que la liste des livraisons de l'entreprise. */
  private scoped(companyId: string): Prisma.DeliveryWhereInput {
    return {
      courier: { companyId },
      proposals: { some: { companyId, status: 'ACCEPTED' } },
    };
  }

  async collect(companyId: string) {
    const where = this.scoped(companyId);
    const [
      byStatus,
      earningsTotal,
      byCourier,
      incidentByCourier,
      deliveredTimes,
      team,
    ] = await Promise.all([
      this.prisma.delivery.groupBy({
        by: ['status'],
        where,
        _count: { _all: true },
      }),
      this.prisma.delivery.aggregate({
        where: { ...where, status: 'DELIVERED' },
        _sum: { courierEarning: true },
      }),
      this.prisma.delivery.groupBy({
        by: ['courierId', 'status'],
        where,
        _count: { _all: true },
        _sum: { courierEarning: true },
      }),
      this.prisma.delivery.groupBy({
        by: ['courierId'],
        where: { ...where, history: { some: { status: 'INCIDENT' } } },
        _count: { _all: true },
      }),
      this.prisma.delivery.findMany({
        where: { ...where, status: 'DELIVERED', pickedUpAt: { not: null } },
        select: { pickedUpAt: true, deliveredAt: true },
      }),
      this.prisma.courier.findMany({
        where: { companyId },
        select: {
          id: true,
          vehicleType: true,
          isAvailable: true,
          status: true,
          user: { select: { firstName: true, lastName: true } },
        },
      }),
    ]);

    return {
      byStatus,
      earningsTotal,
      byCourier,
      incidentByCourier,
      deliveredTimes,
      team,
    };
  }
}
