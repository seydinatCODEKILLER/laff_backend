import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CloudinaryService } from '../../integrations/cloudinary/cloudinary.service.js';
import { CouriersRepository } from '../couriers/couriers.repository.js';
import { UsersRepository } from '../users/users.repository.js';
import { CompaniesRepository } from './companies.repository.js';
import { CompanyStatsRepository } from './company-stats.repository.js';
import * as dto from './dto/company.dto.js';

/** Statuts qui mobilisent un livreur maintenant */
const ACTIVE = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'INCIDENT'] as const;

interface CourierTotals {
  activeMissions: number;
  delivered: number;
  incidents: number;
  earnings: number;
}

const EMPTY_TOTALS: CourierTotals = {
  activeMissions: 0,
  delivered: 0,
  incidents: 0,
  earnings: 0,
};

@Injectable()
export class CompaniesService {
  constructor(
    private readonly companies: CompaniesRepository,
    private readonly couriers: CouriersRepository,
    private readonly users: UsersRepository,
    private readonly cloudinary: CloudinaryService,
    private readonly stats: CompanyStatsRepository,
  ) {}

  findMine(managerId: string) {
    return this.companies.findByManager(managerId);
  }

  async findOne(id: string, managerId: string) {
    const { logoPublicId, ...company } = await this.getManaged(id, managerId);
    return company;
  }

  create(managerId: string, data: dto.CreateCompanyDto) {
    return this.companies.create({ ...data, managerId });
  }

  async update(id: string, managerId: string, data: dto.UpdateCompanyDto) {
    await this.getManaged(id, managerId);
    return this.companies.update(id, data);
  }

  async updateLogo(id: string, managerId: string, buffer: Buffer) {
    const company = await this.getManaged(id, managerId);
    const image = await this.cloudinary.uploadImage(buffer, 'laff/companies');
    const updated = await this.companies.update(id, {
      logoUrl: image.secure_url,
      logoPublicId: image.public_id,
    });
    if (company.logoPublicId)
      await this.cloudinary.delete(company.logoPublicId);
    return updated;
  }

  async invite(id: string, managerId: string, { phone }: dto.InviteCourierDto) {
    await this.getManaged(id, managerId);
    const user = await this.users.findByPhone(phone);
    const courier = user && (await this.couriers.findByUserId(user.id));
    if (!courier || courier.companyId) {
      throw new BadRequestException('Ce numéro ne peut pas être invité');
    }
    return this.couriers.invite(id, courier.id);
  }

  async findCouriers(id: string, managerId: string) {
    await this.getManaged(id, managerId);
    return this.couriers.findByCompany(id);
  }

  /** Le gestionnaire pilote la disponibilité de son équipe (CDC §5.5) :
   *  un livreur hors ligne ne reçoit plus de propositions de mission. */
  async setCourierAvailability(
    id: string,
    managerId: string,
    courierId: string,
    isAvailable: boolean,
  ) {
    await this.getManaged(id, managerId);
    const courier = await this.couriers.findByIdAndCompany(courierId, id);
    if (!courier)
      throw new NotFoundException('Livreur introuvable dans votre équipe');
    if (isAvailable && courier.status !== 'APPROVED') {
      throw new ForbiddenException(
        "Le profil de ce livreur doit d'abord être validé",
      );
    }
    const updated = await this.couriers.update(courierId, { isAvailable });
    return { id: updated.id, isAvailable: updated.isAvailable };
  }

  /** Indicateurs d'activité de l'entreprise et performance de chaque livreur. */
  async getStats(id: string, managerId: string) {
    await this.getManaged(id, managerId);
    const raw = await this.stats.collect(id);

    const byStatus: Record<string, number> = {};
    let total = 0;
    for (const row of raw.byStatus) {
      byStatus[row.status] = row._count._all;
      total += row._count._all;
    }
    const delivered = byStatus.DELIVERED ?? 0;
    const cancelled = byStatus.CANCELLED ?? 0;
    const active = ACTIVE.reduce(
      (sum, status) => sum + (byStatus[status] ?? 0),
      0,
    );

    const durations = raw.deliveredTimes
      .filter((delivery) => delivery.pickedUpAt && delivery.deliveredAt)
      .map(
        (delivery) =>
          (delivery.deliveredAt!.getTime() - delivery.pickedUpAt!.getTime()) /
          60_000,
      );
    const averageDeliveryMinutes = durations.length
      ? durations.reduce((sum, minutes) => sum + minutes, 0) / durations.length
      : null;

    const totals = new Map<string, CourierTotals>();
    const entry = (courierId: string) => {
      let current = totals.get(courierId);
      if (!current) {
        current = { ...EMPTY_TOTALS };
        totals.set(courierId, current);
      }
      return current;
    };
    for (const row of raw.byCourier) {
      if (!row.courierId) continue;
      const counter = entry(row.courierId);
      if ((ACTIVE as readonly string[]).includes(row.status))
        counter.activeMissions += row._count._all;
      if (row.status === 'DELIVERED') {
        counter.delivered += row._count._all;
        counter.earnings += row._sum.courierEarning ?? 0;
      }
    }
    for (const row of raw.incidentByCourier) {
      if (!row.courierId) continue;
      entry(row.courierId).incidents += row._count._all;
    }

    return {
      team: {
        size: raw.team.length,
        approved: raw.team.filter((c) => c.status === 'APPROVED').length,
        available: raw.team.filter(
          (c) => c.status === 'APPROVED' && c.isAvailable,
        ).length,
      },
      deliveries: {
        total,
        byStatus,
        active,
        successRate:
          delivered + cancelled ? delivered / (delivered + cancelled) : null,
        cancellationRate: total ? cancelled / total : null,
        averageDeliveryMinutes,
      },
      earnings: { total: raw.earningsTotal._sum.courierEarning ?? 0 },
      couriers: raw.team
        .map((courier) => ({
          id: courier.id,
          name: `${courier.user.firstName} ${courier.user.lastName}`,
          vehicleType: courier.vehicleType,
          status: courier.status,
          isAvailable: courier.isAvailable,
          ...(totals.get(courier.id) ?? EMPTY_TOTALS),
        }))
        .sort(
          (a, b) => b.delivered - a.delivered || a.name.localeCompare(b.name),
        ),
    };
  }

  async removeCourier(id: string, managerId: string, courierId: string) {
    await this.getManaged(id, managerId);
    if ((await this.couriers.countActiveMissions(courierId)) > 0) {
      throw new ConflictException('Ce livreur a des missions en cours');
    }
    await this.couriers.removeFromCompany(courierId, id);
  }

  private async getManaged(id: string, managerId: string) {
    const company = await this.companies.findManaged(id, managerId);
    if (!company) throw new NotFoundException('Entreprise introuvable');
    return company;
  }

  async setZones(id: string, managerId: string, zoneIds: string[]) {
    await this.getManaged(id, managerId);
    await this.companies.update(id, {
      zones: { set: zoneIds.map((zoneId) => ({ id: zoneId })) },
    });
  }
}
