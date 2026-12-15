import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { DeliveriesService } from './deliveries.service.js';
import {
  CancelDeliveryDto,
  CreateDeliveryDto,
  ListDeliveriesDto,
} from './dto/delivery.dto.js';

@ApiBearerAuth()
@Roles('MERCHANT')
@Controller('shops/:shopId/deliveries')
export class DeliveriesController {
  constructor(private readonly deliveries: DeliveriesService) {}

  @Post()
  create(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateDeliveryDto,
  ) {
    return this.deliveries.create(shopId, user.id, dto);
  }

  @Get()
  findAll(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: ListDeliveriesDto,
  ) {
    return this.deliveries.findAll(shopId, user.id, query);
  }

  @Get(':id')
  findOne(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.deliveries.findOne(shopId, user.id, id);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  confirm(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.deliveries.confirm(shopId, user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CancelDeliveryDto,
  ) {
    return this.deliveries.changeStatus(
      shopId,
      user.id,
      id,
      'CANCELLED',
      dto.reason,
    );
  }
}

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/deliveries')
export class AdminDeliveriesController {
  constructor(private readonly deliveries: DeliveriesService) {}

  @Get()
  findAll(@Query() query: ListDeliveriesDto) {
    return this.deliveries.findAllForAdmin(query);
  }
}
