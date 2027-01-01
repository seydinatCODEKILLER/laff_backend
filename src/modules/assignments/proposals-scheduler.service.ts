import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AssignmentsRepository } from './assignments.repository.js';
import { DeliveriesRepository } from '../deliveries/deliveries.repository.js';
import {
  resolveSlotWindow,
  slotEndDate,
} from '../deliveries/delivery-status.js';
import { ZonesService } from '../pricing/zones.service.js';

/**
 * Tâches planifiées du cycle de vie des missions :
 * - expire les propositions sans réponse (TTL 30 minutes) et alerte les admins ;
 * - détecte les livraisons économiques dont le créneau est dépassé
 *   (une seule alerte par livraison, grâce à slotOverdueAlertedAt).
 */
@Injectable()
export class ProposalsScheduler {
  private readonly logger = new Logger(ProposalsScheduler.name);

  constructor(
    private readonly assignments: AssignmentsRepository,
    private readonly deliveries: DeliveriesRepository,
    private readonly zoneSlots: ZonesService,
    private readonly events: EventEmitter2,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async expireProposals() {
    try {
      const expired = await this.assignments.expirePending();
      for (const proposal of expired) {
        this.events.emit('proposal.expired', { proposalId: proposal.id });
      }
      if (expired.length > 0)
        this.logger.log(`${expired.length} proposition(s) expirée(s)`);
    } catch (error) {
      this.logger.error(`Expiration des propositions : ${String(error)}`);
    }
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async alertOverdueEconomySlots() {
    try {
      const now = new Date();
      const candidates = await this.deliveries.findOverdueEconomy();
      const configs = await this.zoneSlots.configsByZone(
        candidates.map((delivery) => delivery.toZoneId),
      );
      for (const delivery of candidates) {
        if (!delivery.slot || !delivery.scheduledDate) continue;
        const date = delivery.scheduledDate.toISOString().slice(0, 10);
        const window = resolveSlotWindow(
          configs.get(delivery.toZoneId),
          delivery.slot,
        );
        if (slotEndDate(date, window) > now) continue;
        await this.deliveries.markSlotOverdueAlerted(delivery.id);
        this.events.emit('delivery.slot_overdue', { deliveryId: delivery.id });
      }
    } catch (error) {
      this.logger.error(`Créneaux économiques dépassés : ${String(error)}`);
    }
  }
}
