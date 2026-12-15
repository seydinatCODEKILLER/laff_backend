import { Module } from '@nestjs/common';
import { CouriersModule } from '../couriers/couriers.module.js';
import { PricingModule } from '../pricing/pricing.module.js';
import { ShopsModule } from '../shops/shops.module.js';
import { CourierHistoryController } from './courier-history.controller.js';
import { CourierHistoryService } from './courier-history.service.js';
import {
  AdminDeliveriesController,
  DeliveriesController,
} from './deliveries.controller.js';
import { DeliveriesRepository } from './deliveries.repository.js';
import { DeliveriesService } from './deliveries.service.js';
import {
  AdminTrackingController,
  CourierTrackingController,
} from './tracking.controller.js';
import { TrackingService } from './tracking.service.js';

@Module({
  imports: [ShopsModule, PricingModule, CouriersModule],
  controllers: [
    DeliveriesController,
    AdminDeliveriesController,
    CourierTrackingController,
    AdminTrackingController,
    CourierHistoryController,
  ],
  providers: [
    DeliveriesService,
    DeliveriesRepository,
    TrackingService,
    CourierHistoryService,
  ],
  exports: [DeliveriesRepository],
})
export class DeliveriesModule {}
