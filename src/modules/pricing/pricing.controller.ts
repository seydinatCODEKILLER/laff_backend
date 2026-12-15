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
import { ApiBearerAuth } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/auth.decorators.js';
import {
  CreateZoneDto,
  QuoteDto,
  SaveTariffDto,
  UpdateZoneDto,
} from './dto/pricing.dto.js';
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
  createZone(@Body() dto: CreateZoneDto) {
    return this.zones.create(dto);
  }

  @Patch('zones/:zoneId')
  updateZone(
    @Param('zoneId', ParseUUIDPipe) id: string,
    @Body() dto: UpdateZoneDto,
  ) {
    return this.zones.update(id, dto);
  }

  @Get('tariffs')
  findTariffs() {
    return this.pricing.findAll();
  }

  @Put('tariffs')
  saveTariff(@Body() dto: SaveTariffDto) {
    return this.pricing.save(dto);
  }
}
