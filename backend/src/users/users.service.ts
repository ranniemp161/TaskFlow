import { ConflictException, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { users } from '../database/schema';
import { matchesDatabaseError } from '../database/matches-database-error';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateUserDto } from './dto/create-user.dto';

// Never select password_hash for API responses.
const publicColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

/** People in one account's private workspace. */
@Injectable()
export class UsersService {
  constructor(private readonly databaseService: DatabaseService) {}

  async create(accountId: string, input: CreateUserDto) {
    try {
      const [user] = await this.databaseService.db
        .insert(users)
        .values({ ...input, accountId })
        .returning(publicColumns);
      return user;
    } catch (error) {
      if (matchesDatabaseError(error, '23505', 'users_account_email_unique')) {
        throw new ConflictException(
          'A person with this email is already in your workspace',
        );
      }
      throw error;
    }
  }

  findAll(accountId: string, query: PaginationQueryDto) {
    return this.databaseService.db
      .select(publicColumns)
      .from(users)
      .where(eq(users.accountId, accountId))
      .orderBy(asc(users.createdAt), asc(users.id))
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);
  }

  /** True when the person exists in this account's workspace. */
  async isInWorkspace(accountId: string, personId: string): Promise<boolean> {
    const [person] = await this.databaseService.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, personId), eq(users.accountId, accountId)))
      .limit(1);
    return Boolean(person);
  }
}
