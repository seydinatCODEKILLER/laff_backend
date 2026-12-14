import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, ValidateIf } from 'class-validator';
import { VehicleType } from '../../../generated/prisma/client.js';

export class CreateCourierDto {
  @ApiProperty({ enum: VehicleType })
  @IsEnum(VehicleType)
  vehicleType!: VehicleType;
}

export class UpdateCourierDto {
  @ApiPropertyOptional({ enum: VehicleType })
  @ValidateIf((_, v) => v !== undefined)
  @IsEnum(VehicleType)
  vehicleType?: VehicleType;

  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  isAvailable?: boolean;
}
