import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Role } from '../../../generated/prisma/enums.js';

const PUBLIC_ROLES = [
  Role.CLIENT,
  Role.MERCHANT,
  Role.COURIER,
  Role.DELIVERY_COMPANY,
];

export class LoginDto {
  @ApiProperty({ example: '+221771234567' })
  @Matches(/^\+2217\d{8}$/, { message: 'Numéro attendu : +2217XXXXXXXX' })
  phone!: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

export class RegisterDto extends LoginDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  firstName!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  lastName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ enum: PUBLIC_ROLES })
  @IsOptional()
  @IsIn(PUBLIC_ROLES)
  role?: Role;
}

export class RefreshDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
