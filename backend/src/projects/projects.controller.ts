import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { CreateProjectDto } from './dto/create-project.dto';
import { ListProjectsQueryDto } from './dto/list-projects-query.dto';
import { ProjectsService } from './projects.service';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Post()
  create(@CurrentUser() account: AuthUser, @Body() input: CreateProjectDto) {
    return this.service.create(account.id, input);
  }

  @Get()
  findAll(
    @CurrentUser() account: AuthUser,
    @Query() query: ListProjectsQueryDto,
  ) {
    return this.service.findAll(account.id, query);
  }
}
