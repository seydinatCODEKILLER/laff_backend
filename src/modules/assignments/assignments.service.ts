import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
    await this.getConfirmed(deliveryId);
    if (await this.assignments.findOnePending({ deliveryId })) {
      throw new ConflictException('Une proposition est déjà en attente');
    }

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

    return this.assignments.create({
      deliveryId,
      courierId,
      companyId,
      expiresAt: new Date(Date.now() + PROPOSAL_TTL_MS),
    });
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
    await this.assignments.accept(
      proposal.id,
      proposal.deliveryId,
      courier.id,
      userId,
    );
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
    await this.assignments.accept(
      proposal.id,
      proposal.deliveryId,
      courierId,
      managerId,
    );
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
