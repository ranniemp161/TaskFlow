import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { LoginThrottle } from './login-throttle';
import { and, eq, gt, isNotNull, lt, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { sessions, users } from '../database/schema';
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

const registrationClosed = () =>
  new ForbiddenException(
    'Registration is closed. Sign in with the existing account.',
  );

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

  /** Registration is open until the first account exists. */
  async registrationOpen(): Promise<boolean> {
    const [account] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(isNotNull(users.passwordHash))
      .limit(1);
    return !account;
  }

  /**
   * Creates the first (and only) login account, then logs it in.
   * If a person with this email already exists, they gain a password instead.
   * The "no account exists yet" check runs inside the same SQL statement.
   */
  async register(input: RegisterDto): Promise<SessionResponse> {
    // Cheap check first, so closed registration never costs a password hash.
    if (!(await this.registrationOpen())) throw registrationClosed();
    const passwordHash = await hashPassword(input.password);
    const result = await this.db.execute<AuthUser>(sql`
      INSERT INTO users (name, email, password_hash)
      SELECT ${input.name}::text, ${input.email}::text, ${passwordHash}::text
      WHERE NOT EXISTS (SELECT 1 FROM users WHERE password_hash IS NOT NULL)
      ON CONFLICT (email) DO UPDATE
        SET password_hash = EXCLUDED.password_hash, updated_at = now()
        WHERE users.password_hash IS NULL
      RETURNING id, name, email
    `);
    // No row: another registration won the race between the check and here.
    const user = result.rows[0];
    if (!user) throw registrationClosed();
    return this.startSession(user);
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
