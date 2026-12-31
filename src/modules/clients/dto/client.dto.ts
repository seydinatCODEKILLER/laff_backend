import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { DeliveryStatus, TimeSlot } from '../../../generated/prisma/client.js';

/** Liste « mes livraisons » de l'espace client : pagination et filtre statut. */
export class ListClientDeliveriesDto {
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

/**
 * Modification du créneau par le client connecté, sur une livraison
 * adressée à son numéro. Mode économique uniquement, avant l'attribution
 * d'un livreur — mêmes règles que le suivi public par jeton.
 */
export class UpdateClientSlotDto {
  @ApiProperty({ example: '2026-12-20' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  scheduledDate!: string;

  @ApiProperty({ enum: TimeSlot })
  @IsEnum(TimeSlot)
  slot!: TimeSlot;
}
