import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  Matches,
  ValidateNested,
} from 'class-validator';
import { TimeSlot } from '../../../generated/prisma/client.js';
import { TIME_OF_DAY } from '../../deliveries/delivery-status.js';

/** Un créneau proposé par la zone : horaires « HH:MM » en UTC. */
export class ZoneSlotDto {
  @ApiProperty({ enum: TimeSlot, example: 'MORNING' })
  @IsEnum(TimeSlot)
  slot!: TimeSlot;

  @ApiProperty({ example: '08:00' })
  @Matches(TIME_OF_DAY, { message: 'Horaire attendu au format HH:MM' })
  startTime!: string;

  @ApiProperty({ example: '12:00' })
  @Matches(TIME_OF_DAY, { message: 'Horaire attendu au format HH:MM' })
  endTime!: string;
}

/**
 * Configuration complète des créneaux d'une zone : la liste remplace
 * l'existante (config explicite). Au moins un créneau : une zone sans
 * créneau ne permettrait plus aucune livraison économique.
 */
export class ReplaceZoneSlotsDto {
  @ApiProperty({ type: [ZoneSlotDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Une zone propose au moins un créneau' })
  @ArrayUnique<ZoneSlotDto>((entry) => entry.slot, {
    message: 'Chaque créneau ne peut figurer qu’une seule fois',
  })
  @ValidateNested({ each: true })
  @Type(() => ZoneSlotDto)
  slots!: ZoneSlotDto[];
}
