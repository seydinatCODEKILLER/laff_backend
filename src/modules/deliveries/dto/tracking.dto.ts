import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';
import { DeliveryStatus } from '../../../generated/prisma/client.js';

const COURIER = [
  DeliveryStatus.PICKED_UP,
  DeliveryStatus.IN_TRANSIT,
  DeliveryStatus.DELIVERED,
];
const ADMIN = [
  DeliveryStatus.IN_TRANSIT,
  DeliveryStatus.ASSIGNED,
  DeliveryStatus.CONFIRMED,
  DeliveryStatus.CANCELLED,
];

export class CourierStatusDto {
  @ApiProperty({ enum: COURIER })
  @IsIn(COURIER)
  status!: DeliveryStatus;

  @ApiPropertyOptional({ example: '1234' })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{4}$/)
  code?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  cashCollected?: boolean;
}

export class IncidentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  note!: string;
}

export class AdminStatusDto extends IncidentDto {
  @ApiProperty({ enum: ADMIN })
  @IsIn(ADMIN)
  status!: DeliveryStatus;
}

/** Collecte groupée d'une tournée : confirmation d'encaissement éventuelle. */
export class TourPickupDto {
  @ApiPropertyOptional({
    description: 'Obligatoire si une livraison de la tournée est payée par la boutique',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  cashCollected?: boolean;
}