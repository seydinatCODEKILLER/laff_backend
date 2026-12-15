import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CashPayer,
  DeliveryMode,
  DeliveryStatus,
  ParcelSize,
  TimeSlot,
} from '../../../generated/prisma/client.js';

export class CreateDeliveryDto {
  @ApiProperty()
  @IsUUID()
  pickupPointId!: string;

  @ApiProperty()
  @IsUUID()
  destinationZoneId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  recipientName!: string;

  @ApiProperty({ example: '+221771234567' })
  @Matches(/^\+2217\d{8}$/)
  recipientPhone!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  dropoffAddress!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  parcelDescription!: string;

  @ApiProperty({ enum: ParcelSize })
  @IsEnum(ParcelSize)
  parcelSize!: ParcelSize;

  @ApiProperty({ enum: DeliveryMode })
  @IsEnum(DeliveryMode)
  mode!: DeliveryMode;

  @ApiPropertyOptional({ example: '2026-12-20' })
  @ValidateIf((o) => o.mode === 'ECONOMY')
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  scheduledDate?: string;

  @ApiPropertyOptional({ enum: TimeSlot })
  @ValidateIf((o) => o.mode === 'ECONOMY')
  @IsEnum(TimeSlot)
  slot?: TimeSlot;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  instructions?: string;

  @ApiPropertyOptional({ enum: CashPayer, default: 'RECIPIENT' })
  @ValidateIf((_, v) => v !== undefined)
  @IsEnum(CashPayer)
  cashPayer?: CashPayer;
}

export class ListDeliveriesDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional({ enum: DeliveryStatus })
  @IsOptional()
  @IsEnum(DeliveryStatus)
  status?: DeliveryStatus;
}

export class CancelDeliveryDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
