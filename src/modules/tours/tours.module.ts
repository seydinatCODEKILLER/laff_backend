import { Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module.js';
import { AdminToursController } from './tours.controller.js';
import { ToursRepository } from './tours.repository.js';
import { ToursService } from './tours.service.js';

@Module({
  imports: [PricingModule],
  controllers: [AdminToursController],
  providers: [ToursService, ToursRepository],
  exports: [ToursService, ToursRepository],
})
export class ToursModule {}
