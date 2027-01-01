import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

/** Proposition de mission : une livraison OU une tournée, à un partenaire. */
export class ProposeDto {
  @ApiPropertyOptional({ description: 'Livraison isolée à attribuer' })
  @IsOptional()
  @IsUUID()
  deliveryId?: string;

  @ApiPropertyOptional({ description: 'Tournée (phase 2) à attribuer' })
  @IsOptional()
  @IsUUID()
  tourId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courierId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  companyId?: string;
}

export class AssignCourierDto {
  @ApiProperty()
  @IsUUID()
  courierId!: string;
}