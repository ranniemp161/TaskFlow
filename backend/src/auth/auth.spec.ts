import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import request from 'supertest';
import { AppModule } from '../app.module';
import { DatabaseService } from '../database/database.service';
import * as schema from '../database/schema';
import { hashSessionToken } from './session-token';

jest.setTimeout(60_000);

/**
 * Runs the whole app against a real, in-memory Postgres (PGlite) with the
 * real migrations applied, so the SQL behind auth is exercised for real.
 */
describe('Authentication (real database)', () => {
  let app: INestApplication;
  let client: PGlite;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let personId: string;
  let firstToken: string;
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: 'drizzle' });

    // An existing workspace person with no password, like today's data.
    [{ id: personId }] = await db
      .insert(schema.users)
      .values({ name: 'Rannie', email: 'rannie@example.com' })
      .returning({ id: schema.users.id });

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DatabaseService)
      .useValue({ db, checkConnection: async () => {} })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await client.close();
  });

  it('keeps the health check public and everything else protected', async () => {
    await http().get('/health/database').expect(200);
    await http().get('/users').expect(401);
    await http().get('/projects').expect(401);
    await http().get('/tasks').expect(401);
    await http().get('/users').set(bearer('made-up-token')).expect(401);
  });

  it('lets the first registration turn an existing person into the account', async () => {
    await http().get('/auth/status').expect(200, { registrationOpen: true });

    const res = await http()
      .post('/auth/register')
      .send({
        name: 'Ignored New Name',
        email: 'rannie@example.com',
        password: 'a long enough password',
      })
      .expect(201);

    expect(res.body.user).toEqual({
      id: personId,
      name: 'Rannie',
      email: 'rannie@example.com',
    });
    expect(typeof res.body.token).toBe('string');
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    firstToken = res.body.token;
  });

  it('closes registration once an account exists', async () => {
    await http().get('/auth/status').expect(200, { registrationOpen: false });
    await http()
      .post('/auth/register')
      .send({ name: 'Intruder', email: 'x@example.com', password: '12345678x' })
      .expect(403);
  });

  it('gives a logged-in user access, without ever exposing password hashes', async () => {
    await http().get('/auth/me').set(bearer(firstToken)).expect(200, {
      id: personId,
      name: 'Rannie',
      email: 'rannie@example.com',
    });

    const people = await http()
      .get('/users')
      .set(bearer(firstToken))
      .expect(200);
    expect(people.body).toHaveLength(1);
    expect(JSON.stringify(people.body)).not.toMatch(/password/i);
  });

  it('rejects wrong passwords and unknown emails with the same message', async () => {
    const wrong = await http()
      .post('/auth/login')
      .send({ email: 'rannie@example.com', password: 'not the password' })
      .expect(401);
    const unknown = await http()
      .post('/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever123' })
      .expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);

    await http()
      .post('/auth/login')
      .send({ email: 'rannie@example.com' })
      .expect(400);
  });

  it('logs in (email case-insensitive) and logs out only that session', async () => {
    const res = await http()
      .post('/auth/login')
      .send({
        email: ' Rannie@Example.com ',
        password: 'a long enough password',
      })
      .expect(200);
    const secondToken: string = res.body.token;

    await http().post('/auth/logout').set(bearer(secondToken)).expect(204);
    await http().get('/auth/me').set(bearer(secondToken)).expect(401);
    await http().get('/auth/me').set(bearer(firstToken)).expect(200);
  });

  it('refuses expired sessions', async () => {
    await db.insert(schema.sessions).values({
      userId: personId,
      tokenHash: hashSessionToken('expired-token'),
      expiresAt: new Date(Date.now() - 1000),
    });
    await http().get('/auth/me').set(bearer('expired-token')).expect(401);
  });

  it('locks an email after 5 failed sign-ins, even for the right password', async () => {
    const attempt = (password: string) =>
      http()
        .post('/auth/login')
        .send({ email: 'RANNIE@example.com', password });

    for (let i = 0; i < 5; i++) await attempt('guess-' + i).expect(401);
    const locked = await attempt('a long enough password').expect(429);
    expect(locked.body.message).toMatch(/Too many failed sign-in attempts/);
  });
});
