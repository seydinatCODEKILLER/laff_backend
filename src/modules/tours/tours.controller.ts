import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { ToursService } from './tours.service.js';
import {
  CreateTourDto,
  ListToursDto,
  ReorderTourStopsDto,
  TourSuggestionsDto,
} from './dto/tour.dto.js';

/**
 * Tournées (phase 2) — cycle de vie administrateur : suggestions de
 * regroupement, validation (création en brouillon), ajustement des arrêts,
 * annulation. La proposition aux partenaires et l'exécution vivent dans
 * le module assignments.
 */
@ApiBearerAuth()
@ApiTags('tours')
@Roles('ADMIN')
@Controller('admin/tours')
export class AdminToursController {
  constructor(private readonly tours: ToursService) {}

  @Get('pickup-points')
  pickupPoints() {
    return this.tours.listPickupPoints();
  }

  @Get('suggestions')
  suggestions(@Query() dto: TourSuggestionsDto) {
    return this.tours.suggestions(dto);
  }

  @Get()
  findAll(@Query() query: ListToursDto) {
    return this.tours.findAll(query);
  }

  @Post()
  create(@Body() dto: CreateTourDto, @CurrentUser() user: AuthUser) {
    return this.tours.create(dto, user.id);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.tours.findOne(id);
  }

  @Patch(':id/stops')
  @HttpCode(200)
  reorder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReorderTourStopsDto,
  ) {
    return this.tours.reorder(id, dto);
  }

  @Delete(':id/stops/:deliveryId')
  @HttpCode(200)
  removeStop(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
  ) {
    return this.tours.removeStop(id, deliveryId);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.tours.cancel(id);
  }
}