import type {
  AuditAction,
  AuditTargetType,
  Prisma,
} from '../../generated/prisma/client.js';

/**
 * Événement émis par les services métier après une opération sensible
 * (validation d'un partenaire, modification d'un tarif, annulation…).
 *
 * Le module `audit` écoute ce contrat et persiste l'entrée dans `AuditLog` ;
 * aucun module métier ne dépend du module audit, et inversement —
 * même découplage que pour les notifications e-mail.
 */
export const AUDIT_EVENT = 'audit.log';

export interface AuditEvent {
  action: AuditAction;
  /** Auteur de l'action, `null` pour le système (tâches planifiées). */
  actorId: string | null;
  targetType?: AuditTargetType;
  targetId?: string;
  /** Message lisible résumant l'action, figé au moment des faits. */
  description: string;
  /** Contexte additionnel (motif, valeurs avant/après…). */
  metadata?: Prisma.InputJsonValue;
}