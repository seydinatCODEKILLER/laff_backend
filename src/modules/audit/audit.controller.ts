import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/auth.decorators.js';
import { AuditService } from './audit.service.js';
import { ListAuditLogsDto } from './dto/audit.dto.js';

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  findLogs(@Query() filters: ListAuditLogsDto) {
    return this.audit.findLogs(filters);
  }
}
