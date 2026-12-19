import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsISO8601, IsString, Matches } from 'class-validator';
import { TimeSlot } from '../../../generated/prisma/client.js';

/**
 * Modification du créneau par le destinataire, via son lien de suivi.
 * Mode économique uniquement, avant l'attribution d'un livreur.
 */
export class UpdateRecipientSlotDto {
  @ApiProperty({ example: '2026-12-20' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  scheduledDate!: string;

  @ApiProperty({ enum: TimeSlot })
  @IsEnum(TimeSlot)
  slot!: TimeSlot;
}
