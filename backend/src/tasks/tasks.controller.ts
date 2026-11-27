import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TasksService } from './tasks.service';

@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  create(@CurrentUser() account: AuthUser, @Body() input: CreateTaskDto) {
    return this.tasksService.create(account.id, input);
  }

  @Get()
  findAll(@CurrentUser() account: AuthUser, @Query() query: ListTasksQueryDto) {
    return this.tasksService.findAll(account.id, query);
  }

  @Get(':id')
  findOne(
    @CurrentUser() account: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.tasksService.findOne(account.id, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() account: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: UpdateTaskDto,
  ) {
    return this.tasksService.update(account.id, id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() account: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.tasksService.remove(account.id, id);
  }
}
