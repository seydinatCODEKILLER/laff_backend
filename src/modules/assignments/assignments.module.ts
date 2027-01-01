import { Module } from '@nestjs/common';
import { CompaniesModule } from '../companies/companies.module.js';
import { CouriersModule } from '../couriers/couriers.module.js';
import { DeliveriesModule } from '../deliveries/deliveries.module.js';
import {
  AdminAssignmentsController,
  CompanyDeliveriesController,
  CompanyProposalsController,
  CourierMissionsController,
} from './assignments.controller.js';
import { AssignmentsRepository } from './assignments.repository.js';
import { AssignmentsService } from './assignments.service.js';
import { ProposalsScheduler } from './proposals-scheduler.service.js';
import { ToursModule } from '../tours/tours.module.js';
import { PricingModule } from '../pricing/pricing.module.js';

@Module({
  imports: [
    DeliveriesModule,
    CouriersModule,
    CompaniesModule,
    ToursModule,
    PricingModule,
  ],
  controllers: [
    AdminAssignmentsController,
    CourierMissionsController,
    CompanyProposalsController,
    CompanyDeliveriesController,
  ],
  providers: [AssignmentsService, AssignmentsRepository, ProposalsScheduler],
})
export class AssignmentsModule {}
