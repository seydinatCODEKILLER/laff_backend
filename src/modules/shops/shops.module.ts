import { Module } from '@nestjs/common';
import { CloudinaryModule } from '../../integrations/cloudinary/cloudinary.module.js';
import { UsersModule } from '../users/users.module.js';
import { PickupPointsRepository } from './pickup-points.repository.js';
import { ShopsController } from './shops.controller.js';
import { ShopsRepository } from './shops.repository.js';
import { ShopsService } from './shops.service.js';

@Module({
  imports: [UsersModule, CloudinaryModule],
  controllers: [ShopsController],
  providers: [ShopsService, ShopsRepository, PickupPointsRepository],
  exports: [ShopsService, ShopsRepository, PickupPointsRepository],
})
export class ShopsModule {}
