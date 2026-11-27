import { createTestApp, type TestAccount } from '../../test/test-app';
import * as schema from '../database/schema';
import { hashSessionToken } from './session-token';

jest.setTimeout(60_000);

describe('Authentication (real database)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let orphanId: string;
  let first: TestAccount;

  beforeAll(async () => {
    t = await createTestApp();
    // A person left over from before accounts existed (no owning account).
    [{ id: orphanId }] = await t.db
      .insert(schema.users)
      .values({ name: 'Old Person', email: 'old@example.com' })
      .returning({ id: schema.users.id });
  });
  afterAll(() => t.close());

  it('keeps the health check public and everything else protected', async () => {
    await t.http().get('/health/database').expect(200);
    await t.http().get('/users').expect(401);
    await t.http().get('/projects').expect(401);
    await t.http().get('/tasks').expect(401);
    await t
      .http()
      .get('/users')
      .set({ Authorization: 'Bearer made-up-token' })
      .expect(401);
  });

  it('opens on sign-up until the first account exists', async () => {
    await t.http().get('/auth/status').expect(200, { firstAccount: true });
    first = await t.signUp('Rannie', 'rannie@example.com');
    await t.http().get('/auth/status').expect(200, { firstAccount: false });
  });

  it('gives the first account the data that existed before accounts', async () => {
    const people = await t.http().get('/users').set(first.auth).expect(200);
    expect(people.body.map((p: { id: string }) => p.id).sort()).toEqual(
      [first.user.id, orphanId].sort(),
    );
    expect(JSON.stringify(people.body)).not.toMatch(/password/i);
  });

  it('keeps sign-up open: a second account gets its own empty workspace', async () => {
    const second = await t.signUp('Second', 'second@example.com');
    const people = await t.http().get('/users').set(second.auth).expect(200);
    expect(people.body).toEqual([
      expect.objectContaining({ id: second.user.id, name: 'Second' }),
    ]);
  });

  it('refuses a second account for the same email (any letter case)', async () => {
    const res = await t
      .http()
      .post('/auth/register')
      .send({
        name: 'Copy',
        email: 'RANNIE@example.com',
        password: 'another long password',
      })
      .expect(409);
    expect(res.body.message).toMatch(/already exists/);
  });

  it("doesn't let sign-up take over a person in someone else's workspace", async () => {
    // old@example.com is a person in Rannie's workspace, not an account.
    const newcomer = await t.signUp('Newcomer', 'old@example.com');
    expect(newcomer.user.id).not.toBe(orphanId);
    const rannies = await t.http().get('/users').set(first.auth).expect(200);
    expect(rannies.body.map((p: { id: string }) => p.id)).toContain(orphanId);
  });

  it('returns the signed-in user from /auth/me', async () => {
    await t.http().get('/auth/me').set(first.auth).expect(200, first.user);
  });

  it('rejects wrong passwords and unknown emails with the same message', async () => {
    const wrong = await t
      .http()
      .post('/auth/login')
      .send({ email: 'rannie@example.com', password: 'not the password' })
      .expect(401);
    const unknown = await t
      .http()
      .post('/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever123' })
      .expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);
    await t
      .http()
      .post('/auth/login')
      .send({ email: 'rannie@example.com' })
      .expect(400);
  });

  it('logs in (email case-insensitive) and logs out only that session', async () => {
    const res = await t
      .http()
      .post('/auth/login')
      .send({
        email: ' Rannie@Example.com ',
        password: 'a long enough password',
      })
      .expect(200);
    const second = { Authorization: `Bearer ${res.body.token}` };
    await t.http().post('/auth/logout').set(second).expect(204);
    await t.http().get('/auth/me').set(second).expect(401);
    await t.http().get('/auth/me').set(first.auth).expect(200);
  });

  it('refuses expired sessions', async () => {
    await t.db.insert(schema.sessions).values({
      userId: first.user.id,
      tokenHash: hashSessionToken('expired-token'),
      expiresAt: new Date(Date.now() - 1000),
    });
    await t
      .http()
      .get('/auth/me')
      .set({ Authorization: 'Bearer expired-token' })
      .expect(401);
  });

  it('locks an email after 5 failed sign-ins, even for the right password', async () => {
    const attempt = (password: string) =>
      t
        .http()
        .post('/auth/login')
        .send({ email: 'RANNIE@example.com', password });
    for (let i = 0; i < 5; i++) await attempt('guess-' + i).expect(401);
    const locked = await attempt('a long enough password').expect(429);
    expect(locked.body.message).toMatch(/Too many failed sign-in attempts/);
  });
});
