import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/auth.decorators.js';
import { ToursService } from './tours.service.js';
import { TourSuggestionsDto } from './dto/tour.dto.js';

/**
 * Tournées (phase 2) — étape 1 : suggestions de regroupement, calculées
 * à la demande pour l'administrateur. La validation d'une suggestion
 * (création de la tournée, proposition au partenaire, exécution) vient
 * dans les étapes suivantes.
 */
@ApiBearerAuth()
@ApiTags('tours')
@Roles('ADMIN')
@Controller('admin/tours')
export class AdminToursController {
  constructor(private readonly tours: ToursService) {}

  @Get('suggestions')
  suggestions(@Query() dto: TourSuggestionsDto) {
    return this.tours.suggestions(dto);
  }
}