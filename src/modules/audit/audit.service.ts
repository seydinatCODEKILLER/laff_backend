import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { AUDIT_EVENT } from '../../common/events/audit-event.js';
import type { AuditEvent } from '../../common/events/audit-event.js';
import { Paginated } from '../../common/responses/paginated.js';
import { AuditRepository } from './audit.repository.js';
import type { ListAuditLogsDto } from './dto/audit.dto.js';

/**
 * Journal des opérations sensibles (CDC §8).
 * Écoute le contrat `audit.log` émis par les services métier, fige l'entrée
 * (acteur, rôle, description) puis la persiste. Comme pour les notifications,
 * un échec d'écriture est journalisé côté exploitation et ne casse jamais
 * l'opération métier déjà réalisée.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly audit: AuditRepository) {}

  @OnEvent(AUDIT_EVENT)
  async onAuditEvent(event: AuditEvent) {
    try {
      const actor = event.actorId
        ? await this.audit.findActorRole(event.actorId)
        : null;
      await this.audit.create({
        action: event.action,
        actorId: event.actorId,
        actorRole: actor,
        targetType: event.targetType,
        targetId: event.targetId,
        description: event.description,
        metadata: event.metadata,
      });
    } catch (error) {
      // Perte d'entrée d'audit : visible dans les logs, jamais bloquant.
      this.logger.error(
        `Échec journalisation « ${event.action} » : ${String(error)}`,
      );
    }
  }

  /** Page du journal, enrichie du nom des auteurs pour l'affichage. */
  async findLogs(filters: ListAuditLogsDto) {
    const [items, total] = await this.audit.findMany(filters);
    const actors = await this.audit.findActorNames([
      ...new Set(items.map((log) => log.actorId).filter(Boolean) as string[]),
    ]);
    const names = new Map(
      actors.map((a) => [a.id, `${a.firstName} ${a.lastName}`]),
    );

    return new Paginated(
      items.map((log) => ({
        ...log,
        actorName: log.actorId ? (names.get(log.actorId) ?? null) : null,
      })),
      { page: filters.page, limit: filters.limit, total },
    );
  }
}
