import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  Public,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import {
  CreateZoneDto,
  QuoteDto,
  SaveTariffDto,
  UpdateZoneDto,
} from './dto/pricing.dto.js';
import { ReplaceZoneSlotsDto } from './dto/zone-slots.dto.js';
import { PricingService } from './pricing.service.js';
import { ZonesService } from './zones.service.js';

@ApiBearerAuth()
@Controller()
export class PricingController {
  constructor(
    private readonly zones: ZonesService,
    private readonly pricing: PricingService,
  ) {}

  @Get('zones')
  findZones() {
    return this.zones.findAll(true);
  }

  /**
   * Créneaux proposés par une zone : public — le suivi destinataire
   * (par lien jeton, sans session) en a besoin pour proposer les
   * créneaux modifiables. N'expose que des horaires.
   */
  @Public()
  @ApiTags('zones')
  @Get('zones/:zoneId/slots')
  findZoneSlots(@Param('zoneId', ParseUUIDPipe) zoneId: string) {
    return this.zones.findOfferedSlots(zoneId);
  }

  @Get('pricing/quote')
  quote(@Query() dto: QuoteDto) {
    return this.pricing.quote(dto);
  }
}

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin')
export class AdminPricingController {
  constructor(
    private readonly zones: ZonesService,
    private readonly pricing: PricingService,
  ) {}

  @Get('zones')
  findZones() {
    return this.zones.findAll();
  }

  @Post('zones')
  createZone(@CurrentUser() admin: AuthUser, @Body() dto: CreateZoneDto) {
    return this.zones.create(dto, admin.id);
  }

  @Patch('zones/:zoneId')
  updateZone(
    @CurrentUser() admin: AuthUser,
    @Param('zoneId', ParseUUIDPipe) id: string,
    @Body() dto: UpdateZoneDto,
  ) {
    return this.zones.update(id, dto, admin.id);
  }

  /** Vue de configuration : les trois créneaux, proposés ou non. */
  @Get('zones/:zoneId/slots')
  findZoneSlotConfig(@Param('zoneId', ParseUUIDPipe) zoneId: string) {
    return this.zones.findSlotConfig(zoneId);
  }

  /** Remplace la configuration des créneaux de la zone. */
  @Put('zones/:zoneId/slots')
  saveZoneSlotConfig(
    @CurrentUser() admin: AuthUser,
    @Param('zoneId', ParseUUIDPipe) zoneId: string,
    @Body() dto: ReplaceZoneSlotsDto,
  ) {
    return this.zones.saveSlotConfig(zoneId, dto, admin.id);
  }

  @Get('tariffs')
  findTariffs() {
    return this.pricing.findAll();
  }

  @Put('tariffs')
  saveTariff(@CurrentUser() admin: AuthUser, @Body() dto: SaveTariffDto) {
    return this.pricing.save(dto, admin.id);
  }
}
