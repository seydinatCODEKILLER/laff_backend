import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Min,
  ValidateIf,
} from 'class-validator';

export class CreateZoneDto {
  @ApiProperty({ example: 'Keur Massar' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class UpdateZoneDto {
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class QuoteDto {
  @ApiProperty()
  @IsUUID()
  fromZoneId!: string;

  @ApiProperty()
  @IsUUID()
  toZoneId!: string;
}

export class SaveTariffDto extends QuoteDto {
  @ApiProperty({ example: 1500 })
  @IsInt()
  @Min(0)
  standardPrice!: number;

  @ApiProperty({ example: 1100 })
  @IsInt()
  @Min(0)
  economyPrice!: number;
}

export class ZoneIdsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  zoneIds!: string[];
}
