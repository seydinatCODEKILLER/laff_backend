import {
  Body,
  Controller,
  FileTypeValidator,
  Get,
  MaxFileSizeValidator,
  Param,
  ParseEnumPipe,
  ParseFilePipe,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import type {} from 'multer';
import { DocumentType, PartnerType } from '../../generated/prisma/client.js';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { ReviewDto, UploadDocumentDto } from './dto/verification.dto.js';
import { VerificationService } from './verification.service.js';

const MAX_SIZE = 5 * 1024 * 1024;

@ApiBearerAuth()
@Roles('MERCHANT', 'COURIER', 'DELIVERY_COMPANY')
@Controller('verification/:targetType/:targetId/documents')
export class VerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Get()
  findAll(
    @Param('targetType', new ParseEnumPipe(PartnerType)) type: PartnerType,
    @Param('targetId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.verification.findOwnDocuments(type, id, user.id);
  }

  @Get('review')
  latestReview(
    @Param('targetType', new ParseEnumPipe(PartnerType)) type: PartnerType,
    @Param('targetId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.verification.getLatestReview(type, id, user.id);
  }

  @Get(':documentId/url')
  documentUrl(
    @Param('targetType', new ParseEnumPipe(PartnerType)) type: PartnerType,
    @Param('targetId', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.verification.getOwnDocumentUrl(type, id, user.id, documentId);
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['type', 'file'],
      properties: {
        type: { type: 'string', enum: Object.values(DocumentType) },
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SIZE } }))
  upload(
    @Param('targetType', new ParseEnumPipe(PartnerType)) type: PartnerType,
    @Param('targetId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UploadDocumentDto,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_SIZE }),
          new FileTypeValidator({
            fileType: /^(image\/(jpeg|png)|application\/pdf)$/,
          }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.verification.upload(type, id, user.id, dto.type, file.buffer);
  }
}

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/verification')
export class AdminVerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Get('pending')
  findPending() {
    return this.verification.findPending();
  }

  @Get(':targetType/:targetId')
  findDetails(
    @Param('targetType', new ParseEnumPipe(PartnerType)) type: PartnerType,
    @Param('targetId', ParseUUIDPipe) id: string,
  ) {
    return this.verification.findDetails(type, id);
  }

  @Patch(':targetType/:targetId')
  review(
    @Param('targetType', new ParseEnumPipe(PartnerType)) type: PartnerType,
    @Param('targetId', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body() dto: ReviewDto,
  ) {
    return this.verification.review(type, id, admin.id, dto);
  }
}
