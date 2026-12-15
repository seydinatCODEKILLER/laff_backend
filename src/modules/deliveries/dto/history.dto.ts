import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { IsISO8601, IsOptional, Matches } from 'class-validator';
import { ListDeliveriesDto } from './delivery.dto.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class HistoryDto extends PickType(ListDeliveriesDto, [
  'page',
  'limit',
]) {}

export class PeriodDto {
  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(DAY)
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(DAY)
  @IsISO8601({ strict: true })
  to?: string;
}
