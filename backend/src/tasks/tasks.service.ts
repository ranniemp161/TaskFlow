import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { tasks } from '../database/schema';
import { ProjectsService } from '../projects/projects.service';
import { UsersService } from '../users/users.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

const projectMissing = () =>
  new BadRequestException('projectId must reference an existing project');
const assigneeMissing = () =>
  new BadRequestException('assigneeId must reference an existing user');
const taskMissing = (id: string) =>
  new NotFoundException(`Task with ID ${id} not found`);

/**
 * Tasks in one account's private workspace. A task belongs to an account
 * through its project; another account's task, project or person is treated
 * exactly like one that doesn't exist.
 */
@Injectable()
export class TasksService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly projectsService: ProjectsService,
    private readonly usersService: UsersService,
  ) {}

  private get db() {
    return this.databaseService.db;
  }

  /** Matches only tasks whose project is in this account's workspace. */
  private inWorkspace(accountId: string) {
    return inArray(
      tasks.projectId,
      this.projectsService.idsInWorkspace(accountId),
    );
  }

  private async checkAssignee(accountId: string, assigneeId?: string | null) {
    if (
      assigneeId &&
      !(await this.usersService.isInWorkspace(accountId, assigneeId))
    ) {
      throw assigneeMissing();
    }
  }

  async create(accountId: string, input: CreateTaskDto) {
    if (
      !(await this.projectsService.isInWorkspace(accountId, input.projectId))
    ) {
      throw projectMissing();
    }
    await this.checkAssignee(accountId, input.assigneeId);
    const [task] = await this.db
      .insert(tasks)
      .values(input)
      .returning()
      .catch((error: unknown) => this.handleWriteError(error));
    return task;
  }

  async findOne(accountId: string, id: string) {
    const [task] = await this.db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), this.inWorkspace(accountId)));
    if (!task) throw taskMissing(id);
    return task;
  }

  async update(accountId: string, id: string, input: UpdateTaskDto) {
    await this.checkAssignee(accountId, input.assigneeId);
    const [task] = await this.db
      .update(tasks)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(tasks.id, id), this.inWorkspace(accountId)))
      .returning()
      .catch((error: unknown) => this.handleWriteError(error));
    if (!task) throw taskMissing(id);
    return task;
  }

  async remove(accountId: string, id: string) {
    const [deleted] = await this.db
      .delete(tasks)
      .where(and(eq(tasks.id, id), this.inWorkspace(accountId)))
      .returning();
    if (!deleted) throw taskMissing(id);
    return deleted;
  }

  findAll(accountId: string, query: ListTasksQueryDto) {
    const { page, limit, status, projectId, sortBy, order } = query;
    const sortColumn = {
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      title: tasks.title,
    }[sortBy];

    return this.db
      .select()
      .from(tasks)
      .where(
        and(
          this.inWorkspace(accountId),
          status ? eq(tasks.status, status) : undefined,
          projectId ? eq(tasks.projectId, projectId) : undefined,
        ),
      )
      .orderBy(
        order === 'asc' ? asc(sortColumn) : desc(sortColumn),
        asc(tasks.id),
      )
      .limit(limit)
      .offset((page - 1) * limit);
  }

  // The checks above run before the write; if the project or assignee is
  // deleted in between, the foreign key still rejects it. Translate only
  // those reference failures and preserve every other database error.
  private handleWriteError(error: unknown): never {
    let current = error;
    const seen = new Set<unknown>();
    while (
      typeof current === 'object' &&
      current !== null &&
      !seen.has(current)
    ) {
      seen.add(current);
      if (
        'code' in current &&
        current.code === '23503' &&
        'constraint' in current
      ) {
        if (current.constraint === 'tasks_project_id_projects_id_fk') {
          throw projectMissing();
        }
        if (current.constraint === 'tasks_assignee_id_users_id_fk') {
          throw assigneeMissing();
        }
      }
      current = 'cause' in current ? current.cause : undefined;
    }
    throw error;
  }
}
