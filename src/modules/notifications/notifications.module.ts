import { Module } from '@nestjs/common';
import { MessagingModule } from '../../integrations/messaging/messaging.module.js';
import { NotificationsRepository } from './notifications.repository.js';
import { NotificationsService } from './notifications.service.js';

/**
 * Notifications e-mail du domaine « livraisons ».
 * Écoute les événements émis par les autres modules (EventEmitter2) :
 * aucun module métier ne dépend de ce module, et inversement.
 */
@Module({
  imports: [MessagingModule],
  providers: [NotificationsService, NotificationsRepository],
})
export class NotificationsModule {}
