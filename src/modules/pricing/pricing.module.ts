import { Module } from '@nestjs/common';
import {
  AdminPricingController,
  PricingController,
} from './pricing.controller.js';
import { PricingService } from './pricing.service.js';
import { TariffsRepository } from './tariffs.repository.js';
import { ZonesRepository } from './zones.repository.js';
import { ZonesService } from './zones.service.js';

@Module({
  controllers: [PricingController, AdminPricingController],
  providers: [PricingService, ZonesService, ZonesRepository, TariffsRepository],
  exports: [PricingService, ZonesService],
})
export class PricingModule {}
