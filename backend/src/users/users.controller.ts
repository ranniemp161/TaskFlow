import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Post()
  create(@CurrentUser() account: AuthUser, @Body() input: CreateUserDto) {
    return this.service.create(account.id, input);
  }

  @Get()
  findAll(
    @CurrentUser() account: AuthUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.service.findAll(account.id, query);
  }
}
