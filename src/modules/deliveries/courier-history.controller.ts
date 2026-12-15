import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { CourierHistoryService } from './courier-history.service.js';
import { HistoryDto, PeriodDto } from './dto/history.dto.js';

@ApiBearerAuth()
@Roles('COURIER')
@Controller('couriers/me')
export class CourierHistoryController {
  constructor(private readonly courierHistory: CourierHistoryService) {}

  @Get('history')
  history(@CurrentUser() user: AuthUser, @Query() query: HistoryDto) {
    return this.courierHistory.history(user.id, query);
  }

  @Get('earnings')
  earnings(@CurrentUser() user: AuthUser, @Query() query: PeriodDto) {
    return this.courierHistory.earnings(user.id, query);
  }
}
