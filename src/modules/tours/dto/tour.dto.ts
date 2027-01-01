import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  TourStatus,
  TimeSlot,
  VehicleType,
} from '../../../generated/prisma/client.js';

/** Suggestions de tournées pour un jour, un créneau et un point de collecte. */
export class TourSuggestionsDto {
  @ApiProperty()
  @IsUUID()
  pickupPointId!: string;

  @ApiProperty({ example: '2026-12-20' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  date!: string;

  @ApiProperty({ enum: TimeSlot })
  @IsEnum(TimeSlot)
  slot!: TimeSlot;

  /** Profil de capacité cible ; la moto domine à Dakar. */
  @ApiPropertyOptional({ enum: VehicleType, default: VehicleType.MOTORBIKE })
  @IsOptional()
  @IsEnum(VehicleType)
  vehicle: VehicleType = VehicleType.MOTORBIKE;
}

/**
 * Validation d'une suggestion : les livraisons sont données dans l'ordre
 * choisi par l'administrateur (l'ordre du moteur n'est qu'une proposition).
 * Les estimations sont toujours recalculées côté serveur.
 */
export class CreateTourDto {
  @ApiProperty()
  @IsUUID()
  pickupPointId!: string;

  @ApiProperty({ example: '2026-12-20' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  date!: string;

  @ApiProperty({ enum: TimeSlot })
  @IsEnum(TimeSlot)
  slot!: TimeSlot;

  @ApiProperty({ type: [String], minItems: 2, maxItems: 20 })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(20)
  @IsUUID(undefined, { each: true })
  deliveryIds!: string[];
}

/** Réordonnancement des arrêts d'une tournée brouillon. */
export class ReorderTourStopsDto {
  @ApiProperty({ type: [String], minItems: 2, maxItems: 20 })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(20)
  @IsUUID(undefined, { each: true })
  deliveryIds!: string[];
}

/** Liste des tournées : pagination et filtres. */
export class ListToursDto {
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

  @ApiPropertyOptional({ enum: TourStatus })
  @IsOptional()
  @IsEnum(TourStatus)
  status?: TourStatus;

  @ApiPropertyOptional({ example: '2026-12-20' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}