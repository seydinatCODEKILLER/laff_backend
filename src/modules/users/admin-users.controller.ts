import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { Paginated } from '../../common/responses/paginated.js';
import {
  CurrentUser,
  Roles,
  type AuthUser,
} from '../auth/decorators/auth.decorators.js';
import { UsersRepository } from './users.repository.js';

class SetActiveDto {
  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;
}

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: UsersRepository) {}

  @Get()
  async findAll(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    const current = Math.max(page, 1);
    const [items, total] = await this.users.findMany(current, 20);
    return new Paginated(items, { page: current, limit: 20, total });
  }

  @Patch(':id')
  setActive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body() dto: SetActiveDto,
  ) {
    if (id === admin.id)
      throw new BadRequestException('Action impossible sur votre compte');
    return this.users.update(id, { isActive: dto.isActive });
  }
}
