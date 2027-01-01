import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { MailService } from '../../integrations/messaging/mail.service.js';
import {
  adminAssignmentRequired,
  deliveryCompleted,
  EmailTemplate,
  incidentReported,
  missionAssigned,
  missionCancelled,
  proposalExpired,
  proposalReceived,
  slotOverdue,
  tourAssigned,
  tourProposalExpired,
  tourProposalReceived,
  type TourEmailData,
} from './templates.js';
import { NotificationsRepository } from './notifications.repository.js';

interface TourEvent {
  tourId: string;
  courierId: string;
}

interface DeliveryEvent {
  deliveryId: string;
}

interface ProposalEvent {
  proposalId: string;
}

interface MissionAssignedEvent {
  deliveryId: string;
  courierId: string;
}

/**
 * Notifications e-mail, pilotées par les événements du domaine.
 * Les services métier émettent (EventEmitter2), ce module écoute et envoie :
 * aucune dépendance directe entre les modules, et un échec d'e-mail
 * ne casse jamais le flux principal (tout est attrapé et journalisé).
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly mail: MailService,
    private readonly repo: NotificationsRepository,
  ) {}

  /* Boutique confirme : la livraison attend une proposition (attribution manuelle). */
  @OnEvent('delivery.confirmed')
  async onDeliveryConfirmed({ deliveryId }: DeliveryEvent) {
    await this.guard('delivery.confirmed', async () => {
      const [delivery, admins] = await Promise.all([
        this.repo.findDelivery(deliveryId),
        this.repo.adminEmails(),
      ]);
      if (delivery)
        await this.sendAll(admins, adminAssignmentRequired(delivery));
    });
  }

  @OnEvent('proposal.created')
  async onProposalCreated({ proposalId }: ProposalEvent) {
    await this.guard('proposal.created', async () => {
      const proposal = await this.repo.findProposal(proposalId);
      if (!proposal || proposal.status !== 'PENDING') return;

      // Tournée (phase 2) : e-mail dédié avec le circuit complet.
      if (proposal.tourId) {
        const tour = await this.repo.findTour(proposal.tourId);
        if (!tour) return;
        const email = await this.partnerEmail(
          proposal.courierId,
          proposal.companyId,
        );
        if (email)
          await this.send(
            email,
            tourProposalReceived(this.tourEmailData(tour), proposal.expiresAt!),
          );
        return;
      }

      if (!proposal.deliveryId) return;
      const delivery = await this.repo.findDelivery(proposal.deliveryId);
      if (!delivery) return;

      if (proposal.courierId) {
        const courier = await this.repo.courierEmail(proposal.courierId);
        const email = courier?.user.email;
        if (email)
          await this.send(
            email,
            proposalReceived(delivery, proposal.expiresAt!),
          );
        return;
      }
      if (proposal.companyId) {
        const company = await this.repo.companyManagerEmail(proposal.companyId);
        const email = company?.manager.email;
        if (email)
          await this.send(
            email,
            proposalReceived(delivery, proposal.expiresAt!),
          );
      }
    });
  }

  /* Tournée acceptée : le livreur reçoit son circuit complet. */
  @OnEvent('tour.assigned')
  async onTourAssigned({ tourId, courierId }: TourEvent) {
    await this.guard('tour.assigned', async () => {
      const [tour, courier] = await Promise.all([
        this.repo.findTour(tourId),
        this.repo.courierEmail(courierId),
      ]);
      const email = courier?.user.email;
      if (tour && email)
        await this.send(email, tourAssigned(this.tourEmailData(tour)));
    });
  }

  /* Proposition acceptée : le livreur a la mission. */
  @OnEvent('mission.assigned')
  async onMissionAssigned({ deliveryId, courierId }: MissionAssignedEvent) {
    await this.guard('mission.assigned', async () => {
      const [delivery, courier] = await Promise.all([
        this.repo.findDelivery(deliveryId),
        this.repo.courierEmail(courierId),
      ]);
      const email = courier?.user.email;
      if (delivery && email) await this.send(email, missionAssigned(delivery));
    });
  }

  /* Livraison annulée : le livreur (et son entreprise) perdent la mission. */
  @OnEvent('delivery.cancelled')
  async onDeliveryCancelled({ deliveryId }: DeliveryEvent) {
    await this.guard('delivery.cancelled', async () => {
      const delivery = await this.repo.findDelivery(deliveryId);
      if (!delivery?.courier) return;

      const courier = await this.repo.courierEmail(delivery.courier.id);
      if (courier?.user.email)
        await this.send(courier.user.email, missionCancelled(delivery));

      // L'entreprise est informée quand son livreur était mobilisé.
      if (delivery.courier.companyId) {
        const company = await this.repo.companyManagerEmail(
          delivery.courier.companyId,
        );
        if (company?.manager.email)
          await this.send(company.manager.email, missionCancelled(delivery));
      }
    });
  }

  /* Incident signalé : la boutique et les admins doivent être au courant. */
  @OnEvent('delivery.incident')
  async onDeliveryIncident({ deliveryId }: DeliveryEvent) {
    await this.guard('delivery.incident', async () => {
      const delivery = await this.repo.findDelivery(deliveryId);
      if (!delivery) return;
      const template = incidentReported(
        delivery,
        delivery.history[0]?.note ?? null,
      );
      const [admins, shopUsers] = await Promise.all([
        this.repo.adminEmails(),
        this.repo.shopEmails(delivery.shopId),
      ]);
      await this.sendAll([...admins, ...shopUsers], template);
    });
  }

  /* Livraison terminée : la boutique est prévenue. */
  @OnEvent('delivery.delivered')
  async onDeliveryDelivered({ deliveryId }: DeliveryEvent) {
    await this.guard('delivery.delivered', async () => {
      const delivery = await this.repo.findDelivery(deliveryId);
      if (!delivery) return;
      const shopUsers = await this.repo.shopEmails(delivery.shopId);
      await this.sendAll(shopUsers, deliveryCompleted(delivery));
    });
  }

  /* Proposition expirée (cron) : la livraison reste à attribuer. */
  @OnEvent('proposal.expired')
  async onProposalExpired({ proposalId }: ProposalEvent) {
    await this.guard('proposal.expired', async () => {
      const proposal = await this.repo.findProposal(proposalId);
      if (!proposal || proposal.status !== 'EXPIRED') return;

      // Tournée (phase 2) : la tournée reste en brouillon.
      if (proposal.tourId) {
        const tour = await this.repo.findTour(proposal.tourId);
        if (!tour) return;
        const admins = await this.repo.adminEmails();
        await this.sendAll(
          admins,
          tourProposalExpired(this.tourEmailData(tour)),
        );
        return;
      }

      if (!proposal.deliveryId) return;
      const delivery = await this.repo.findDelivery(proposal.deliveryId);
      if (!delivery) return;
      const admins = await this.repo.adminEmails();
      await this.sendAll(admins, proposalExpired(delivery));
    });
  }

  /* Créneau économique dépassé (cron) : alerter les admins une seule fois. */
  @OnEvent('delivery.slot_overdue')
  async onSlotOverdue({ deliveryId }: DeliveryEvent) {
    await this.guard('delivery.slot_overdue', async () => {
      const [delivery, admins] = await Promise.all([
        this.repo.findDelivery(deliveryId),
        this.repo.adminEmails(),
      ]);
      if (delivery) await this.sendAll(admins, slotOverdue(delivery));
    });
  }

  /* ---------------------------------------------------------------- */

  /** Adresse e-mail du partenaire visé par une proposition. */
  private async partnerEmail(
    courierId: string | null,
    companyId: string | null,
  ) {
    if (courierId) {
      const courier = await this.repo.courierEmail(courierId);
      return courier?.user.email ?? null;
    }
    if (companyId) {
      const company = await this.repo.companyManagerEmail(companyId);
      return company?.manager.email ?? null;
    }
    return null;
  }

  /** Adaptation de la tournée brute vers les données d'e-mail. */
  private tourEmailData(
    tour: NonNullable<Awaited<ReturnType<NotificationsRepository['findTour']>>>,
  ): TourEmailData {
    return {
      reference: tour.reference,
      scheduledDate: tour.scheduledDate,
      slot: tour.slot,
      pickupAddress: tour.pickupPoint.address,
      shopName: tour.pickupPoint.shop.name,
      distanceMeters: tour.distanceMeters,
      durationMinutes: tour.durationMinutes,
      stops: tour.deliveries,
    };
  }

  private async guard(name: string, run: () => Promise<void>) {
    try {
      await run();
    } catch (error) {
      this.logger.error(`Échec notification « ${name} » : ${String(error)}`);
    }
  }

  private async send(to: string, template: EmailTemplate) {
    await this.mail.send(to, template.subject, template.text, template.html);
  }

  private async sendAll(
    recipients: { email: string | null }[],
    template: EmailTemplate,
  ) {
    const emails = [
      ...new Set(recipients.map((r) => r.email).filter(Boolean)),
    ] as string[];
    await Promise.all(emails.map((to) => this.send(to, template)));
  }
}
