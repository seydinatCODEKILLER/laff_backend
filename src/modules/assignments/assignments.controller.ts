import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { AssignmentsService } from './assignments.service.js';
import { AssignCourierDto, ProposeDto } from './dto/assignment.dto.js';

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/assignments')
export class AdminAssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get('candidates/:deliveryId')
  candidates(@Param('deliveryId', ParseUUIDPipe) id: string) {
    return this.assignments.candidates(id);
  }

  @Post()
  propose(@Body() dto: ProposeDto) {
    return this.assignments.propose(dto);
  }

  @Get('tour-candidates/:tourId')
  tourCandidates(@Param('tourId', ParseUUIDPipe) id: string) {
    return this.assignments.tourCandidates(id);
  }
}

@ApiBearerAuth()
@Roles('COURIER')
@Controller('couriers/me')
export class CourierMissionsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get('proposals')
  findProposals(@CurrentUser() user: AuthUser) {
    return this.assignments.findForCourier(user.id);
  }

  @Get('missions')
  findMissions(@CurrentUser() user: AuthUser) {
    return this.assignments.findMissions(user.id);
  }

  @Post('proposals/:id/accept')
  @HttpCode(204)
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.assignments.acceptByCourier(user.id, id);
  }

  @Post('proposals/:id/reject')
  @HttpCode(204)
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.assignments.rejectByCourier(user.id, id);
  }
}

@ApiBearerAuth()
@Roles('DELIVERY_COMPANY')
@Controller('companies/:companyId/proposals')
export class CompanyProposalsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  findAll(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assignments.findForCompany(companyId, user.id);
  }

  @Post(':id/accept')
  @HttpCode(204)
  accept(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: AssignCourierDto,
  ) {
    return this.assignments.acceptByCompany(
      companyId,
      user.id,
      id,
      dto.courierId,
    );
  }

  @Post(':id/reject')
  @HttpCode(204)
  reject(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assignments.rejectByCompany(companyId, user.id, id);
  }
}

@ApiBearerAuth()
@Roles('DELIVERY_COMPANY')
@Controller('companies/:companyId/deliveries')
export class CompanyDeliveriesController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  findAll(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assignments.findCompanyDeliveries(companyId, user.id);
  }
}
