import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller.js';
import { AuditRepository } from './audit.repository.js';
import { AuditService } from './audit.service.js';

/**
 * Journal des opérations sensibles.
 * Écoute le contrat `audit.log` (EventEmitter2) émis par les autres modules :
 * aucun module métier ne dépend de ce module, et inversement.
 */
@Module({
  controllers: [AuditController],
  providers: [AuditService, AuditRepository],
})
export class AuditModule {}
