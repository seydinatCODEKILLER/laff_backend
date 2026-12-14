import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

const PHONE = /^\+221\d{9}$/;

export class CreateCompanyDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: '+221771234567' })
  @Matches(PHONE)
  phone!: string;
}

export class UpdateCompanyDto extends PartialType(CreateCompanyDto, {
  skipNullProperties: false,
}) {}

export class InviteCourierDto {
  @ApiProperty({ example: '+221771234567' })
  @Matches(PHONE)
  phone!: string;
}
