import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { VehicleType } from '../../generated/prisma/client.js';
import { CompaniesRepository } from '../companies/companies.repository.js';
import { CouriersRepository } from '../couriers/couriers.repository.js';
import { DeliveriesRepository } from '../deliveries/deliveries.repository.js';
import {
  VEHICLE_CAPACITY,
  VEHICLE_MAX_STOPS,
  volumeOf,
} from '../tours/grouping/capacity.js';
import { ToursRepository } from '../tours/tours.repository.js';
import { AssignmentsRepository } from './assignments.repository.js';
import { ProposeDto } from './dto/assignment.dto.js';

const PROPOSAL_TTL_MS = 30 * 60_000;
const MAX_ACTIVE_MISSIONS = 5;

/** Vue d'une tournée pour les vérifications d'attribution. */
interface TourView {
  id: string;
  status: string;
  scheduledDate: Date;
  slot: string;
  deliveries: {
    id: string;
    fromZoneId: string;
    parcelSize: 'SMALL' | 'MEDIUM' | 'LARGE';
  }[];
}

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly assignments: AssignmentsRepository,
    private readonly deliveries: DeliveriesRepository,
    private readonly couriers: CouriersRepository,
    private readonly companies: CompaniesRepository,
    private readonly tours: ToursRepository,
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

  /** Candidats pour une tournée : éligibles par zone ET capables en volume. */
  async tourCandidates(tourId: string) {
    const tour = await this.getProposableTour(tourId);
    const zoneId = tour.deliveries[0]!.fromZoneId;
    const volumeUnits = volumeOf(
      tour.deliveries.map((stop) => stop.parcelSize),
    );
    const [couriers, companies] = await Promise.all([
      this.couriers.findEligible(zoneId),
      this.companies.findEligible(zoneId),
    ]);
    return {
      tour: {
        id: tour.id,
        stops: tour.deliveries.length,
        volumeUnits,
      },
      // Une entreprise choisit son livreur à l'acceptation : la capacité
      // y sera vérifiée. Pour un indépendant, elle l'est dès ici.
      couriers: couriers.filter((courier) =>
        this.vehicleCanCarry(
          courier.vehicleType,
          volumeUnits,
          tour.deliveries.length,
        ),
      ),
      companies,
    };
  }

  async propose({ deliveryId, tourId, courierId, companyId }: ProposeDto) {
    if (Boolean(deliveryId) === Boolean(tourId))
      throw new BadRequestException('Choisissez une livraison ou une tournée');
    if (Boolean(courierId) === Boolean(companyId))
      throw new BadRequestException('Choisissez un livreur ou une entreprise');

    if (deliveryId)
      return this.proposeDelivery(deliveryId, courierId, companyId);
    return this.proposeTour(tourId!, courierId, companyId);
  }

  /* ---------------- Propositions : livraisons isolées ---------------- */

  private async proposeDelivery(
    deliveryId: string,
    courierId?: string,
    companyId?: string,
  ) {
    const delivery = await this.getConfirmed(deliveryId);
    if (delivery.tourId)
      throw new ConflictException(
        'Cette livraison fait partie d’une tournée : proposez la tournée',
      );
    if (await this.assignments.findOnePending({ deliveryId }))
      throw new ConflictException('Une proposition est déjà en attente');

    // Mode économique : la mission est planifiée pour un créneau précis,
    // on ne l'attribue pas avant le jour prévu.
    this.assertProposableToday(delivery);

    await this.getPartner(courierId, companyId, delivery.fromZoneId);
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

  /* ---------------- Propositions : tournées ---------------- */

  private async proposeTour(
    tourId: string,
    courierId?: string,
    companyId?: string,
  ) {
    const tour = await this.getProposableTour(tourId);
    if (await this.assignments.findOnePending({ tourId }))
      throw new ConflictException('Une proposition est déjà en attente');

    // Une tournée regroupe des livraisons économiques : jour J, comme elles.
    this.assertProposableToday({
      mode: 'ECONOMY',
      scheduledDate: tour.scheduledDate,
    });

    const target = await this.getPartner(
      courierId,
      companyId,
      tour.deliveries[0]!.fromZoneId,
    );
    if (courierId) {
      // Un indépendant répond en son nom : son véhicule doit pouvoir
      // porter toute la tournée, dès la proposition.
      this.assertVehicleCanCarry(
        (target as { vehicleType: VehicleType }).vehicleType,
        volumeOf(tour.deliveries.map((stop) => stop.parcelSize)),
        tour.deliveries.length,
      );
    }

    const proposal = await this.assignments.create({
      tourId,
      courierId,
      companyId,
      expiresAt: new Date(Date.now() + PROPOSAL_TTL_MS),
    });
    this.events.emit('proposal.created', { proposalId: proposal.id });
    return proposal;
  }

  /** Tournée proposable : existe, brouillon d'au moins deux arrêts. */
  private async getProposableTour(tourId: string): Promise<TourView> {
    const tour = await this.tours.findWithStops(tourId);
    if (!tour) throw new NotFoundException('Tournée introuvable');
    if (tour.status !== 'DRAFT')
      throw new ConflictException(
        'Cette tournée est déjà attribuée ou annulée',
      );
    if (tour.deliveries.length < 2)
      throw new ConflictException('Cette tournée a perdu des arrêts');
    return tour;
  }

  /* ---------------- Vues livreur et entreprise ---------------- */

  async findForCourier(userId: string) {
    const courier = await this.getCourier(userId);
    return this.assignments.findPending({ courierId: courier.id });
  }

  async findMissions(userId: string) {
    const courier = await this.getCourier(userId);
    return this.deliveries.findByCourier(courier.id);
  }

  /* ---------------- Acceptation et refus ---------------- */

  async acceptByCourier(userId: string, proposalId: string) {
    const courier = await this.getCourier(userId);
    if (courier.status !== 'APPROVED')
      throw new BadRequestException('Profil non validé');
    const proposal = await this.getProposal({
      id: proposalId,
      courierId: courier.id,
    });

    if (proposal.tourId) {
      const tour = await this.getProposableTour(proposal.tourId);
      await this.checkCapacity(courier.id, tour.deliveries.length);
      this.assertVehicleCanCarry(
        courier.vehicleType,
        volumeOf(tour.deliveries.map((stop) => stop.parcelSize)),
        tour.deliveries.length,
      );
      await this.assignments.acceptTour(
        proposal.id,
        tour.id,
        courier.id,
        userId,
      );
      this.events.emit('tour.assigned', {
        tourId: tour.id,
        courierId: courier.id,
      });
      return;
    }

    if (!proposal.deliveryId)
      throw new ConflictException('Proposition inconnue');
    await this.checkCapacity(courier.id);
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

    if (proposal.tourId) {
      const tour = await this.getProposableTour(proposal.tourId);
      await this.checkCapacity(courierId, tour.deliveries.length);
      this.assertVehicleCanCarry(
        courier.vehicleType,
        volumeOf(tour.deliveries.map((stop) => stop.parcelSize)),
        tour.deliveries.length,
      );
      await this.assignments.acceptTour(
        proposal.id,
        tour.id,
        courierId,
        managerId,
      );
      this.events.emit('tour.assigned', { tourId: tour.id, courierId });
      return;
    }

    if (!proposal.deliveryId)
      throw new ConflictException('Proposition inconnue');
    await this.checkCapacity(courierId);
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

  /* ---------------- Gardes privées ---------------- */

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

  /** Partenaire destinataire de la proposition : validé, disponible, dans la zone. */
  private async getPartner(
    courierId?: string,
    companyId?: string,
    zoneId?: string,
  ) {
    const target = courierId
      ? await this.couriers.findById(courierId)
      : await this.companies.findById(companyId!);
    if (target?.status !== 'APPROVED')
      throw new BadRequestException('Partenaire non validé');
    if ('isAvailable' in target && !target.isAvailable) {
      throw new BadRequestException('Livreur indisponible');
    }
    if (!zoneId || !target.zones.some((zone) => zone.id === zoneId)) {
      throw new BadRequestException(
        'Ce partenaire ne couvre pas la zone de collecte',
      );
    }
    return target;
  }

  private vehicleCanCarry(
    vehicle: VehicleType,
    volumeUnits: number,
    stops: number,
  ) {
    return (
      volumeUnits <= VEHICLE_CAPACITY[vehicle] &&
      stops <= VEHICLE_MAX_STOPS[vehicle]
    );
  }

  private assertVehicleCanCarry(
    vehicle: VehicleType,
    volumeUnits: number,
    stops: number,
  ) {
    if (!this.vehicleCanCarry(vehicle, volumeUnits, stops)) {
      throw new BadRequestException(
        `Ce véhicule ne peut pas porter cette tournée (${volumeUnits} unités, ${stops} arrêts)`,
      );
    }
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

  /** Capacité en missions : une tournée en ajoute autant que d'arrêts. */
  private async checkCapacity(courierId: string, additional = 1) {
    if (
      (await this.couriers.countActiveMissions(courierId)) + additional >
      MAX_ACTIVE_MISSIONS
    ) {
      throw new ConflictException(
        'Nombre maximal de missions en cours atteint',
      );
    }
  }

  /** Une livraison économique (ou une tournée) ne peut être attribuée qu'à partir de son jour J. */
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
        `Mission planifiée pour le ${delivery.scheduledDate.toISOString().slice(0, 10)} : attendez le jour J pour l'attribuer`,
      );
    }
  }

  async findCompanyDeliveries(companyId: string, managerId: string) {
    await this.checkCompany(companyId, managerId);
    return this.deliveries.findByCompany(companyId);
  }
}