import { Module } from '@nestjs/common';
import { CloudinaryModule } from '../../integrations/cloudinary/cloudinary.module.js';
import { CompaniesModule } from '../companies/companies.module.js';
import { CouriersModule } from '../couriers/couriers.module.js';
import { ShopsModule } from '../shops/shops.module.js';
import {
  AdminVerificationController,
  VerificationController,
} from './verification.controller.js';
import { VerificationRepository } from './verification.repository.js';
import { VerificationService } from './verification.service.js';

@Module({
  imports: [ShopsModule, CouriersModule, CompaniesModule, CloudinaryModule],
  controllers: [VerificationController, AdminVerificationController],
  providers: [VerificationService, VerificationRepository],
})
export class VerificationModule {}
