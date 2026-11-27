import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { LoginThrottle } from './login-throttle';
import { and, eq, gt, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { matchesDatabaseError } from '../database/matches-database-error';
import { projects, sessions, users } from '../database/schema';
import type { AuthUser, SessionResponse } from './auth.types';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { hashPassword, verifyPassword } from './password';
import {
  hashSessionToken,
  newSessionToken,
  SESSION_TTL_MS,
} from './session-token';

const authUserColumns = { id: users.id, name: users.name, email: users.email };

@Injectable()
export class AuthService {
  // Used to spend the same time on unknown emails as on wrong passwords,
  // so response timing doesn't reveal which emails have accounts.
  private dummyHash?: Promise<string>;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly loginThrottle: LoginThrottle,
  ) {}

  private get db() {
    return this.databaseService.db;
  }

  /** True until the first account exists, so the app can open on sign-up. */
  async isFirstAccount(): Promise<boolean> {
    const [account] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(isNotNull(users.passwordHash))
      .limit(1);
    return !account;
  }

  /**
   * Creates a login account with its own private workspace, then logs it in.
   * The account is also the first person in that workspace (it owns itself).
   */
  async register(input: RegisterDto): Promise<SessionResponse> {
    const passwordHash = await hashPassword(input.password);
    const id = randomUUID();
    let account: AuthUser;
    try {
      [account] = await this.db
        .insert(users)
        .values({ id, accountId: id, ...input, passwordHash })
        .returning(authUserColumns);
    } catch (error) {
      if (matchesDatabaseError(error, '23505', 'users_login_email_unique')) {
        throw new ConflictException(
          'An account with this email already exists. Sign in instead.',
        );
      }
      throw error;
    }

    // Data from before accounts existed has no owner; the first sign-up gets it.
    await this.db
      .update(users)
      .set({ accountId: id })
      .where(isNull(users.accountId));
    await this.db
      .update(projects)
      .set({ accountId: id })
      .where(isNull(projects.accountId));

    return this.startSession(account);
  }

  async login(input: LoginDto): Promise<SessionResponse> {
    // Checked before any password hashing, so a locked email costs nothing.
    const throttleKey = input.email.toLowerCase();
    const waitMs = this.loginThrottle.retryAfterMs(throttleKey);
    if (waitMs > 0) {
      const minutes = Math.ceil(waitMs / 60_000);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const [account] = await this.db
      .select({ ...authUserColumns, passwordHash: users.passwordHash })
      .from(users)
      .where(
        and(
          sql`lower(${users.email}) = lower(${input.email})`,
          isNotNull(users.passwordHash),
        ),
      )
      .limit(1);

    const valid = account?.passwordHash
      ? await verifyPassword(input.password, account.passwordHash)
      : await this.spendEqualTime(input.password);
    if (!account || !valid) {
      this.loginThrottle.recordFailure(throttleKey);
      throw new UnauthorizedException('Invalid email or password.');
    }
    this.loginThrottle.reset(throttleKey);

    // Housekeeping: drop this user's expired sessions.
    await this.db
      .delete(sessions)
      .where(
        and(
          eq(sessions.userId, account.id),
          lt(sessions.expiresAt, new Date()),
        ),
      );

    return this.startSession({
      id: account.id,
      name: account.name,
      email: account.email,
    });
  }

  /** The user for a valid, unexpired session token; null otherwise. */
  async userForSession(token: string): Promise<AuthUser | null> {
    const [user] = await this.db
      .select(authUserColumns)
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(
          eq(sessions.tokenHash, hashSessionToken(token)),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);
    return user ?? null;
  }

  async logout(token: string): Promise<void> {
    await this.db
      .delete(sessions)
      .where(eq(sessions.tokenHash, hashSessionToken(token)));
  }

  private async startSession(user: AuthUser): Promise<SessionResponse> {
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.db.insert(sessions).values({
      userId: user.id,
      tokenHash: hashSessionToken(token),
      expiresAt,
    });
    return { user, token, expiresAt };
  }

  private async spendEqualTime(password: string): Promise<false> {
    this.dummyHash ??= hashPassword('timing-equalizer-not-a-real-password');
    await verifyPassword(password, await this.dummyHash);
    return false;
  }
}
