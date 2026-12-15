import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { CouriersService } from './couriers.service.js';
import { CreateCourierDto, UpdateCourierDto } from './dto/courier.dto.js';
import { ZoneIdsDto } from '../pricing/dto/pricing.dto.js';

@ApiBearerAuth()
@Roles('COURIER')
@Controller('couriers/me')
export class CouriersController {
  constructor(private readonly couriers: CouriersService) {}

  @Get()
  findMine(@CurrentUser() user: AuthUser) {
    return this.couriers.findMine(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCourierDto) {
    return this.couriers.create(user.id, dto);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateCourierDto) {
    return this.couriers.update(user.id, dto);
  }

  @Put('zones')
  @HttpCode(204)
  setZones(@CurrentUser() user: AuthUser, @Body() dto: ZoneIdsDto) {
    return this.couriers.setZones(user.id, dto.zoneIds);
  }

  @Get('invitations')
  findInvitations(@CurrentUser() user: AuthUser) {
    return this.couriers.findInvitations(user.id);
  }

  @Post('invitations/:companyId/accept')
  @HttpCode(204)
  accept(
    @CurrentUser() user: AuthUser,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return this.couriers.accept(user.id, companyId);
  }

  @Delete('invitations/:companyId')
  @HttpCode(204)
  decline(
    @CurrentUser() user: AuthUser,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return this.couriers.decline(user.id, companyId);
  }

  @Delete('company')
  @HttpCode(204)
  leaveCompany(@CurrentUser() user: AuthUser) {
    return this.couriers.leaveCompany(user.id);
  }
}
