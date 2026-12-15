import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsString,
  ValidateIf,
} from 'class-validator';
import {
  DocumentType,
  VerificationStatus,
} from '../../../generated/prisma/client.js';

const DECISIONS = [
  VerificationStatus.APPROVED,
  VerificationStatus.REJECTED,
  VerificationStatus.SUSPENDED,
];

export class UploadDocumentDto {
  @ApiProperty({ enum: DocumentType })
  @IsEnum(DocumentType)
  type!: DocumentType;
}

export class ReviewDto {
  @ApiProperty({ enum: DECISIONS })
  @IsIn(DECISIONS)
  status!: VerificationStatus;

  @ApiPropertyOptional({
    description: 'Obligatoire en cas de rejet ou de suspension',
  })
  @ValidateIf((o) => o.status !== 'APPROVED' || o.reason !== undefined)
  @IsString()
  @IsNotEmpty()
  reason?: string;
}
