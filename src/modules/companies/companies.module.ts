import { Module } from '@nestjs/common';
import { CloudinaryModule } from '../../integrations/cloudinary/cloudinary.module.js';
import { CouriersModule } from '../couriers/couriers.module.js';
import { UsersModule } from '../users/users.module.js';
import { CompaniesController } from './companies.controller.js';
import { CompaniesRepository } from './companies.repository.js';
import { CompaniesService } from './companies.service.js';
import { CompanyStatsRepository } from './company-stats.repository.js';

@Module({
  imports: [UsersModule, CouriersModule, CloudinaryModule],
  controllers: [CompaniesController],
  providers: [CompaniesService, CompaniesRepository, CompanyStatsRepository],
  exports: [CompaniesRepository],
})
export class CompaniesModule {}
