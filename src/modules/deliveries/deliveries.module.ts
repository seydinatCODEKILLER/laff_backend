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
import { RecipientTrackingController } from './recipient-tracking.controller.js';
import { RecipientTrackingService } from './recipient-tracking.service.js';
import {
  AdminTrackingController,
  CourierTrackingController,
} from './tracking.controller.js';
import { TrackingService } from './tracking.service.js';
import {
  CompanyToursController,
  CourierToursController,
} from './tour-execution.controller.js';
import { ToursModule } from '../tours/tours.module.js';

@Module({
  imports: [ShopsModule, PricingModule, CouriersModule, ToursModule],
  controllers: [
    DeliveriesController,
    AdminDeliveriesController,
    CourierTrackingController,
    AdminTrackingController,
    CourierHistoryController,
    RecipientTrackingController,
    CourierToursController,
    CompanyToursController,
  ],
  providers: [
    DeliveriesService,
    DeliveriesRepository,
    TrackingService,
    CourierHistoryService,
    RecipientTrackingService,
  ],
  exports: [DeliveriesRepository],
})
export class DeliveriesModule {}
