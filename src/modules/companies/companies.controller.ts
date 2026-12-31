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
  UploadedFile,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type {} from 'multer';
import {
  ImageUpload,
  imagePipe,
} from '../../common/decorators/image-upload.js';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { CompaniesService } from './companies.service.js';
import * as dto from './dto/company.dto.js';
import { ZoneIdsDto } from '../pricing/dto/pricing.dto.js';

@ApiBearerAuth()
@Roles('DELIVERY_COMPANY')
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  findMine(@CurrentUser() user: AuthUser) {
    return this.companies.findMine(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: dto.CreateCompanyDto) {
    return this.companies.create(user.id, body);
  }

  @Get(':companyId/stats')
  findStats(
    @Param('companyId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.companies.getStats(id, user.id);
  }

  @Get(':companyId')
  findOne(
    @Param('companyId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.companies.findOne(id, user.id);
  }

  @Patch(':companyId')
  update(
    @Param('companyId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: dto.UpdateCompanyDto,
  ) {
    return this.companies.update(id, user.id, body);
  }

  @Put(':companyId/logo')
  @ImageUpload()
  updateLogo(
    @Param('companyId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @UploadedFile(imagePipe) file: Express.Multer.File,
  ) {
    return this.companies.updateLogo(id, user.id, file.buffer);
  }

  @Put(':companyId/zones')
  @HttpCode(204)
  setZones(
    @Param('companyId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: ZoneIdsDto,
  ) {
    return this.companies.setZones(id, user.id, body.zoneIds);
  }

  @Post(':companyId/invitations')
  invite(
    @Param('companyId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: dto.InviteCourierDto,
  ) {
    return this.companies.invite(id, user.id, body);
  }

  @Get(':companyId/couriers')
  findCouriers(
    @Param('companyId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.companies.findCouriers(id, user.id);
  }

  @Patch(':companyId/couriers/:courierId/availability')
  setCourierAvailability(
    @Param('companyId', ParseUUIDPipe) id: string,
    @Param('courierId', ParseUUIDPipe) courierId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: dto.SetCourierAvailabilityDto,
  ) {
    return this.companies.setCourierAvailability(
      id,
      user.id,
      courierId,
      body.isAvailable,
    );
  }

  @Delete(':companyId/couriers/:courierId')
  @HttpCode(204)
  removeCourier(
    @Param('companyId', ParseUUIDPipe) id: string,
    @Param('courierId', ParseUUIDPipe) courierId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.companies.removeCourier(id, user.id, courierId);
  }
}
