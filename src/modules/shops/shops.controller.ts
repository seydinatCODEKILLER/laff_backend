import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpCode,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import type {} from 'multer';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import * as dto from './dto/shop.dto.js';
import { ShopsService } from './shops.service.js';

const MAX_SIZE = 5 * 1024 * 1024;

@ApiBearerAuth()
@Roles('MERCHANT')
@Controller('shops')
export class ShopsController {
  constructor(private readonly shops: ShopsService) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.shops.findAll(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: dto.CreateShopDto) {
    return this.shops.create(user.id, body);
  }

  @Get(':shopId')
  findOne(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.shops.findOne(shopId, user.id);
  }

  @Patch(':shopId')
  update(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: dto.UpdateShopDto,
  ) {
    return this.shops.update(shopId, user.id, body);
  }

  @Put(':shopId/logo')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SIZE } }))
  updateLogo(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @CurrentUser() user: AuthUser,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_SIZE }),
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp)$/ }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.shops.updateLogo(shopId, user.id, file.buffer);
  }

  @Get(':shopId/members')
  findMembers(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.shops.findMembers(shopId, user.id);
  }

  @Post(':shopId/members')
  addMember(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: dto.AddMemberDto,
  ) {
    return this.shops.addMember(shopId, user.id, body);
  }

  @Delete(':shopId/members/:memberId')
  @HttpCode(204)
  removeMember(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.shops.removeMember(shopId, user.id, memberId);
  }

  @Get(':shopId/pickup-points')
  findPoints(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.shops.findPoints(shopId, user.id);
  }

  @Post(':shopId/pickup-points')
  createPoint(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: dto.CreatePickupPointDto,
  ) {
    return this.shops.createPoint(shopId, user.id, body);
  }

  @Patch(':shopId/pickup-points/:pointId')
  updatePoint(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('pointId', ParseUUIDPipe) pointId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: dto.UpdatePickupPointDto,
  ) {
    return this.shops.updatePoint(shopId, user.id, pointId, body);
  }

  @Delete(':shopId/pickup-points/:pointId')
  @HttpCode(204)
  deletePoint(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('pointId', ParseUUIDPipe) pointId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.shops.deletePoint(shopId, user.id, pointId);
  }
}
