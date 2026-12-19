import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';

const PHONE = /^\+221\d{9}$/;

export class CreateShopDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: '+221771234567' })
  @Matches(PHONE)
  phone!: string;
}
export class UpdateShopDto extends PartialType(CreateShopDto, {
  skipNullProperties: false,
}) {}

export class CreatePickupPointDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  label!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  address!: string;

  @ApiProperty({ example: 14.7167 })
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ example: -17.4677 })
  @IsLongitude()
  longitude!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  zoneId?: string;
}
export class UpdatePickupPointDto extends PartialType(CreatePickupPointDto, {
  skipNullProperties: false,
}) {}

export class AddMemberDto {
  @ApiProperty({ example: '+221771234567' })
  @Matches(PHONE)
  phone!: string;
}
