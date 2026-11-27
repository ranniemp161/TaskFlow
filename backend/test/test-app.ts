import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import * as schema from '../src/database/schema';

export type TestAccount = {
  user: { id: string; name: string; email: string };
  token: string;
  /** Header for authenticated requests: `.set(account.auth)`. */
  auth: { Authorization: string };
};

/**
 * The whole app (global AuthGuard and validation included) running against a
 * real in-memory Postgres (PGlite) with the real migrations applied.
 */
export async function createTestApp() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'drizzle' });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DatabaseService)
    .useValue({ db, checkConnection: async () => {} })
    .compile();
  const app: INestApplication = moduleRef.createNestApplication();
  // Match main.ts so requests exercise production validation options.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();

  const http = () => request(app.getHttpServer());

  async function signUp(
    name: string,
    email: string,
    password = 'a long enough password',
  ): Promise<TestAccount> {
    const res = await http()
      .post('/auth/register')
      .send({ name, email, password })
      .expect(201);
    return {
      user: res.body.user,
      token: res.body.token,
      auth: { Authorization: `Bearer ${res.body.token}` },
    };
  }

  async function close() {
    await app.close();
    await client.close();
  }

  return { app, db, http, signUp, close };
}
