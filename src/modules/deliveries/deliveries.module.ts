import { Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module.js';
import { ShopsModule } from '../shops/shops.module.js';
import {
  AdminDeliveriesController,
  DeliveriesController,
} from './deliveries.controller.js';
import { DeliveriesRepository } from './deliveries.repository.js';
import { DeliveriesService } from './deliveries.service.js';

@Module({
  imports: [ShopsModule, PricingModule],
  controllers: [DeliveriesController, AdminDeliveriesController],
  providers: [DeliveriesService, DeliveriesRepository],
  exports: [DeliveriesRepository],
})
export class DeliveriesModule {}
