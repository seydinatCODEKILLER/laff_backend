import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class ProposeDto {
  @ApiProperty()
  @IsUUID()
  deliveryId!: string;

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
