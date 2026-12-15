import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import {
  AdminStatusDto,
  CourierStatusDto,
  IncidentDto,
} from './dto/tracking.dto.js';
import { TrackingService } from './tracking.service.js';

@ApiBearerAuth()
@Roles('COURIER')
@Controller('couriers/me/missions/:id')
export class CourierTrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Post('status')
  @HttpCode(200)
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CourierStatusDto,
  ) {
    return this.tracking.courierUpdate(user.id, id, dto.status, dto);
  }

  @Post('incident')
  @HttpCode(200)
  incident(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: IncidentDto,
  ) {
    return this.tracking.courierUpdate(user.id, id, 'INCIDENT', {
      note: dto.note,
    });
  }
}

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/deliveries/:id')
export class AdminTrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Get()
  findDetails(@Param('id', ParseUUIDPipe) id: string) {
    return this.tracking.findDetails(id);
  }

  @Patch('status')
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body() dto: AdminStatusDto,
  ) {
    return this.tracking.adminUpdate(admin.id, id, dto.status, dto.note);
  }
}
