import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CompaniesRepository } from '../companies/companies.repository.js';
import { CouriersRepository } from '../couriers/couriers.repository.js';
import { DeliveriesRepository } from '../deliveries/deliveries.repository.js';
import { AssignmentsRepository } from './assignments.repository.js';
import { ProposeDto } from './dto/assignment.dto.js';

const PROPOSAL_TTL_MS = 30 * 60_000;
const MAX_ACTIVE_MISSIONS = 5;

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly assignments: AssignmentsRepository,
    private readonly deliveries: DeliveriesRepository,
    private readonly couriers: CouriersRepository,
    private readonly companies: CompaniesRepository,
    private readonly events: EventEmitter2,
  ) {}

  async candidates(deliveryId: string) {
    const delivery = await this.getConfirmed(deliveryId);
    const [couriers, companies] = await Promise.all([
      this.couriers.findEligible(delivery.fromZoneId),
      this.companies.findEligible(delivery.fromZoneId),
    ]);
    return { couriers, companies };
  }

  async propose({ deliveryId, courierId, companyId }: ProposeDto) {
    const delivery = await this.getConfirmed(deliveryId);
    if (Boolean(courierId) === Boolean(companyId)) {
      throw new BadRequestException('Choisissez un livreur ou une entreprise');
    }
    if (await this.assignments.findOnePending({ deliveryId })) {
      throw new ConflictException('Une proposition est déjà en attente');
    }

    // Mode économique : la mission est planifiée pour un créneau précis,
    // on ne l'attribue pas avant le jour prévu.
    this.assertProposableToday(delivery);

    const target = courierId
      ? await this.couriers.findById(courierId)
      : await this.companies.findById(companyId!);
    if (target?.status !== 'APPROVED')
      throw new BadRequestException('Partenaire non validé');
    if ('isAvailable' in target && !target.isAvailable) {
      throw new BadRequestException('Livreur indisponible');
    }

    if (!target.zones.some((zone) => zone.id === delivery.fromZoneId)) {
      throw new BadRequestException(
        'Ce partenaire ne couvre pas la zone de collecte',
      );
    }

    const proposal = await this.assignments.create({
      deliveryId,
      courierId,
      companyId,
      expiresAt: new Date(Date.now() + PROPOSAL_TTL_MS),
    });
    // Le partenaire dispose de 30 minutes pour répondre : prévenons-le.
    this.events.emit('proposal.created', { proposalId: proposal.id });
    return proposal;
  }

  /** Une livraison économique ne peut être attribuée qu'à partir de son jour J. */
  private assertProposableToday(delivery: {
    mode: string;
    scheduledDate: Date | null;
  }) {
    if (delivery.mode !== 'ECONOMY' || !delivery.scheduledDate) return;
    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    if (delivery.scheduledDate > todayUtc) {
      throw new BadRequestException(
        `Livraison économique planifiée pour le ${delivery.scheduledDate.toISOString().slice(0, 10)} : attendez le jour J pour l'attribuer`,
      );
    }
  }

  async findForCourier(userId: string) {
    const courier = await this.getCourier(userId);
    return this.assignments.findPending({ courierId: courier.id });
  }

  async findMissions(userId: string) {
    const courier = await this.getCourier(userId);
    return this.deliveries.findByCourier(courier.id);
  }

  async acceptByCourier(userId: string, proposalId: string) {
    await this.checkCapacity(userId);
    const courier = await this.getCourier(userId);
    if (courier.status !== 'APPROVED')
      throw new BadRequestException('Profil non validé');
    const proposal = await this.getProposal({
      id: proposalId,
      courierId: courier.id,
    });
    if (!proposal.deliveryId)
      throw new ConflictException(
        'Proposition de tournée : acceptation à venir (phase 2)',
      );
    await this.assignments.accept(
      proposal.id,
      proposal.deliveryId,
      courier.id,
      userId,
    );
    this.events.emit('mission.assigned', {
      deliveryId: proposal.deliveryId,
      courierId: courier.id,
    });
  }

  async rejectByCourier(userId: string, proposalId: string) {
    const courier = await this.getCourier(userId);
    await this.getProposal({ id: proposalId, courierId: courier.id });
    await this.assignments.reject(proposalId);
  }

  async findForCompany(companyId: string, managerId: string) {
    await this.checkCompany(companyId, managerId);
    return this.assignments.findPending({ companyId });
  }

  async acceptByCompany(
    companyId: string,
    managerId: string,
    proposalId: string,
    courierId: string,
  ) {
    await this.checkCapacity(courierId);
    const company = await this.checkCompany(companyId, managerId);
    const courier = await this.couriers.findById(courierId);
    if (
      company.status !== 'APPROVED' ||
      courier?.companyId !== companyId ||
      courier.status !== 'APPROVED'
    ) {
      throw new BadRequestException('Ce livreur ne peut pas être affecté');
    }
    const proposal = await this.getProposal({ id: proposalId, companyId });
    if (!proposal.deliveryId)
      throw new ConflictException(
        'Proposition de tournée : acceptation à venir (phase 2)',
      );
    await this.assignments.accept(
      proposal.id,
      proposal.deliveryId,
      courierId,
      managerId,
    );
    this.events.emit('mission.assigned', {
      deliveryId: proposal.deliveryId,
      courierId,
    });
  }

  async rejectByCompany(
    companyId: string,
    managerId: string,
    proposalId: string,
  ) {
    await this.checkCompany(companyId, managerId);
    await this.getProposal({ id: proposalId, companyId });
    await this.assignments.reject(proposalId);
  }

  private async getConfirmed(id: string) {
    const delivery = await this.deliveries.findById(id);
    if (!delivery) throw new NotFoundException('Livraison introuvable');
    if (delivery.status !== 'CONFIRMED')
      throw new ConflictException('Livraison non attribuable');
    return delivery;
  }

  private async getCourier(userId: string) {
    const courier = await this.couriers.findByUserId(userId);
    if (!courier) throw new NotFoundException('Profil livreur introuvable');
    return courier;
  }

  private async checkCompany(id: string, managerId: string) {
    const company = await this.companies.findManaged(id, managerId);
    if (!company) throw new NotFoundException('Entreprise introuvable');
    return company;
  }

  private async getProposal(where: {
    id: string;
    courierId?: string;
    companyId?: string;
  }) {
    const proposal = await this.assignments.findOnePending(where);
    if (!proposal) throw new NotFoundException('Proposition introuvable');
    return proposal;
  }

  private async checkCapacity(courierId: string) {
    if (
      (await this.couriers.countActiveMissions(courierId)) >=
      MAX_ACTIVE_MISSIONS
    ) {
      throw new ConflictException(
        'Nombre maximal de missions en cours atteint',
      );
    }
  }

  async findCompanyDeliveries(companyId: string, managerId: string) {
    await this.checkCompany(companyId, managerId);
    return this.deliveries.findByCompany(companyId);
  }
}
