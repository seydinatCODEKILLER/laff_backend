import { Body, Controller, Get, HttpCode, Param, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/auth.decorators.js';
import { UpdateRecipientSlotDto } from './dto/recipient.dto.js';
import { RecipientTrackingService } from './recipient-tracking.service.js';

/**
 * Suivi destinataire : routes publiques (sans compte, sans mot de passe).
 * L'accès se fait par le jeton du lien de suivi transmis par la boutique.
 * Le limiteur global de requêtes (100/min) reste actif.
 */
@ApiTags('recipient-tracking')
@Public()
@Controller('tracking/:token')
export class RecipientTrackingController {
  constructor(private readonly tracking: RecipientTrackingService) {}

  @Get()
  find(@Param('token') token: string) {
    return this.tracking.findByToken(token);
  }

  @Patch()
  @HttpCode(200)
  changeSlot(
    @Param('token') token: string,
    @Body() dto: UpdateRecipientSlotDto,
  ) {
    return this.tracking.changeSlot(token, dto);
  }
}
