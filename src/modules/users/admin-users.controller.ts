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
import { ListUsersDto } from './dto/list-users.dto.js';
import { UsersService } from './users.service.js';

class SetActiveDto {
  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;
}

@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/users')
export class AdminUsersController {
  constructor(
    private readonly users: UsersRepository,
    private readonly usersService: UsersService,
  ) {}

  @Get()
  async findAll(@Query() query: ListUsersDto) {
    const { page, limit, ...filters } = query;
    const [items, total] = await this.users.findMany(page, limit, filters);
    return new Paginated(items, { page, limit, total });
  }

  @Patch(':id')
  setActive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body() dto: SetActiveDto,
  ) {
    if (id === admin.id)
      throw new BadRequestException('Action impossible sur votre compte');
    return this.usersService.setActive(id, admin.id, dto.isActive);
  }
}
