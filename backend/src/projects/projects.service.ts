import { BadRequestException, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { projects } from '../database/schema';
import { matchesDatabaseError } from '../database/matches-database-error';
import { UsersService } from '../users/users.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { ListProjectsQueryDto } from './dto/list-projects-query.dto';

const ownerMissing = () =>
  new BadRequestException('ownerId must reference an existing user');

/** Projects in one account's private workspace. */
@Injectable()
export class ProjectsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly usersService: UsersService,
  ) {}

  async create(accountId: string, input: CreateProjectDto) {
    // Another account's person gets the same answer as a missing one.
    if (!(await this.usersService.isInWorkspace(accountId, input.ownerId))) {
      throw ownerMissing();
    }
    try {
      const [project] = await this.databaseService.db
        .insert(projects)
        .values({ ...input, accountId })
        .returning();
      return project;
    } catch (error) {
      // The owner was deleted between the check and the insert.
      if (
        matchesDatabaseError(error, '23503', 'projects_owner_id_users_id_fk')
      ) {
        throw ownerMissing();
      }
      throw error;
    }
  }

  findAll(accountId: string, query: ListProjectsQueryDto) {
    return this.databaseService.db
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.accountId, accountId),
          query.ownerId ? eq(projects.ownerId, query.ownerId) : undefined,
        ),
      )
      .orderBy(asc(projects.createdAt), asc(projects.id))
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);
  }

  /** Subquery of the project IDs in this account's workspace. */
  idsInWorkspace(accountId: string) {
    return this.databaseService.db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.accountId, accountId));
  }

  /** True when the project exists in this account's workspace. */
  async isInWorkspace(accountId: string, projectId: string): Promise<boolean> {
    const [project] = await this.databaseService.db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.accountId, accountId)))
      .limit(1);
    return Boolean(project);
  }
}
