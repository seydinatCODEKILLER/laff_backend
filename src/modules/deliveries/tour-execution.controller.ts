import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { ToursService } from '../tours/tours.service.js';
import { TourPickupDto } from './dto/tracking.dto.js';
import { TrackingService } from './tracking.service.js';

/**
 * Exécution des tournées (phase 2, étape 4).
 *
 * Le livreur voit ses tournées actives avec leurs arrêts ordonnés — chaque
 * arrêt reste une livraison à part entière (machine à états, code, espèces).
 * La collecte groupée fait passer tous les arrêts restants à « collectés »
 * d'un coup : les colis sont récupérés ensemble au point de collecte.
 */
@ApiBearerAuth()
@ApiTags('tours')
@Roles('COURIER')
@Controller('couriers/me/tours')
export class CourierToursController {
  constructor(
    private readonly toursService: ToursService,
    private readonly tracking: TrackingService,
  ) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.toursService.findActiveForCourier(user.id);
  }

  /** Collecte groupée : « j'ai récupéré tous les colis chez la boutique ». */
  @Post(':id/pickup')
  @HttpCode(200)
  pickup(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: TourPickupDto,
  ) {
    return this.tracking.courierPickupTour(user.id, id, dto);
  }
}

/** Suivi des tournées de l'équipe, pour le gestionnaire d'entreprise. */
@ApiBearerAuth()
@ApiTags('tours')
@Roles('DELIVERY_COMPANY')
@Controller('companies/:companyId/tours')
export class CompanyToursController {
  constructor(private readonly toursService: ToursService) {}

  @Get()
  findAll(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.toursService.findActiveForCompany(companyId, user.id);
  }
}
