import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { ClientsService } from './clients.service.js';
import {
  ListClientDeliveriesDto,
  UpdateClientSlotDto,
} from './dto/client.dto.js';

/**
 * Espace client : les livraisons adressées au numéro du compte.
 *
 * Pas de restriction de rôle au-delà de l'authentification : tout
 * utilisateur connecté peut être le destinataire d'une livraison (un
 * commerçant reçoit aussi des colis) et l'appartenance se vérifie par
 * le numéro de téléphone — jamais par le rôle. Les autres espaces
 * (boutique, livreur, entreprise) restent, eux, réservés à leurs rôles.
 */
@ApiBearerAuth()
@ApiTags('clients')
@Controller('clients/me')
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get('deliveries')
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListClientDeliveriesDto,
  ) {
    return this.clients.findAll(user.id, query);
  }

  @Get('deliveries/:id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.clients.findOne(user.id, id);
  }

  @Patch('deliveries/:id/slot')
  @HttpCode(200)
  changeSlot(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateClientSlotDto,
  ) {
    return this.clients.changeSlot(user.id, id, dto);
  }
}
