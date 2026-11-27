import { createTestApp, type TestAccount } from '../test/test-app';

jest.setTimeout(60_000);

type Row = Record<string, unknown> & { id: string };

/**
 * People, projects and tasks through the real HTTP API and a real database,
 * with two accounts to prove each workspace is private.
 */
describe('Workspace (real database)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let alice: TestAccount;
  let bob: TestAccount;
  let aliceProject: Row;
  let bobProject: Row;
  let bobPerson: Row;

  const post = (who: TestAccount, path: string, body: object) =>
    t.http().post(path).set(who.auth).send(body);
  const get = (who: TestAccount, path: string) =>
    t.http().get(path).set(who.auth);

  beforeAll(async () => {
    t = await createTestApp();
    alice = await t.signUp('Alice', 'alice@example.com');
    bob = await t.signUp('Bob', 'bob@example.com');
    bobPerson = (
      await post(bob, '/users', { name: 'Bob Helper', email: 'help@b.com' })
    ).body;
    bobProject = (
      await post(bob, '/projects', { name: 'Bob secret', ownerId: bob.user.id })
    ).body;
  });
  afterAll(() => t.close());

  describe('people, projects and tasks', () => {
    it('creates a person, their project, then a task (trimming names)', async () => {
      const person = await post(alice, '/users', {
        name: ' Carol ',
        email: ' carol@example.com ',
      }).expect(201);
      expect(person.body).toMatchObject({
        name: 'Carol',
        email: 'carol@example.com',
      });

      const project = await post(alice, '/projects', {
        name: ' Launch ',
        ownerId: person.body.id,
      }).expect(201);
      expect(project.body).toMatchObject({
        name: 'Launch',
        ownerId: person.body.id,
      });
      aliceProject = project.body;

      const task = await post(alice, '/tasks', {
        title: 'First task',
        projectId: aliceProject.id,
        assigneeId: person.body.id,
      }).expect(201);
      expect(task.body).toMatchObject({ status: 'todo', title: 'First task' });
    });

    it('refuses a duplicate email within one workspace only', async () => {
      const res = await post(alice, '/users', {
        name: 'Carol again',
        email: 'CAROL@example.com',
      }).expect(409);
      expect(res.body.message).toBe(
        'A person with this email is already in your workspace',
      );
      // Another workspace may list the same person independently.
      await post(bob, '/users', {
        name: 'Carol',
        email: 'carol@example.com',
      }).expect(201);
    });

    it.each([
      ['/users', {}],
      ['/users', { name: ' ', email: 'person@example.com' }],
      ['/users', { name: 'Person', email: 'bad' }],
      ['/users', { name: 'Person', email: 'p@example.com', admin: true }],
      ['/projects', {}],
      ['/projects', { name: 'Project', ownerId: 'bad' }],
      ['/projects', { name: 'Project', ownerId: null }],
      ['/tasks', { title: 'No project' }],
      [
        '/tasks',
        { title: '', projectId: '7b7632f8-1229-4cba-85d1-1877af6be99b' },
      ],
    ])('rejects invalid %s body %j', async (path, body) => {
      await post(alice, path, body).expect(400);
    });

    it('rejects a project owner that does not exist', async () => {
      const res = await post(alice, '/projects', {
        name: 'Ghost',
        ownerId: '7b7632f8-1229-4cba-85d1-1877af6be99b',
      }).expect(400);
      expect(res.body.message).toBe('ownerId must reference an existing user');
    });

    it('filters projects by owner and paginates', async () => {
      for (const name of ['P2', 'P3'])
        await post(alice, '/projects', {
          name,
          ownerId: alice.user.id,
        }).expect(201);
      const mine = await get(
        alice,
        `/projects?ownerId=${alice.user.id}&limit=1&page=2`,
      ).expect(200);
      expect(mine.body.map((p: Row) => p.name)).toEqual(['P3']);
    });

    it('lists tasks newest first by default, with filters, sorting and pages', async () => {
      for (const title of ['Bravo', 'Alpha', 'Charlie'])
        await post(alice, '/tasks', {
          title,
          projectId: aliceProject.id,
        }).expect(201);
      const all = await get(
        alice,
        `/tasks?projectId=${aliceProject.id}`,
      ).expect(200);
      expect(all.body.map((x: Row) => x.title)).toEqual([
        'Charlie',
        'Alpha',
        'Bravo',
        'First task',
      ]);

      const page = await get(
        alice,
        `/tasks?projectId=${aliceProject.id}&sortBy=title&order=asc&limit=2&page=2`,
      ).expect(200);
      expect(page.body.map((x: Row) => x.title)).toEqual([
        'Charlie',
        'First task',
      ]);

      const firstTask = all.body.find((x: Row) => x.title === 'First task');
      await t
        .http()
        .patch(`/tasks/${firstTask.id}`)
        .set(alice.auth)
        .send({ status: 'done' })
        .expect(200);
      const done = await get(
        alice,
        `/tasks?projectId=${aliceProject.id}&status=done`,
      ).expect(200);
      expect(done.body.map((x: Row) => x.title)).toEqual(['First task']);
    });

    it('updates fields, refreshes updatedAt, and clears nullable fields', async () => {
      const created = await post(alice, '/tasks', {
        title: 'Edit me',
        description: 'Old',
        projectId: aliceProject.id,
        assigneeId: alice.user.id,
      }).expect(201);
      const updated = await t
        .http()
        .patch(`/tasks/${created.body.id}`)
        .set(alice.auth)
        .send({ title: 'Edited', description: null, assigneeId: null })
        .expect(200);
      expect(updated.body).toMatchObject({
        title: 'Edited',
        description: null,
        assigneeId: null,
      });
      expect(new Date(updated.body.updatedAt).getTime()).toBeGreaterThan(
        new Date(created.body.updatedAt).getTime(),
      );
    });

    it('deletes a task with 204, then reports it missing', async () => {
      const created = await post(alice, '/tasks', {
        title: 'Delete me',
        projectId: aliceProject.id,
      }).expect(201);
      const del = await t
        .http()
        .delete(`/tasks/${created.body.id}`)
        .set(alice.auth)
        .expect(204);
      expect(del.text).toBe('');
      await get(alice, `/tasks/${created.body.id}`).expect(404);
    });
  });

  describe('privacy between accounts', () => {
    let aliceTask: Row;

    beforeAll(async () => {
      aliceTask = (
        await post(alice, '/tasks', {
          title: 'Alice private',
          projectId: aliceProject.id,
        })
      ).body;
    });

    it("never lists another account's people, projects or tasks", async () => {
      const people = await get(bob, '/users?limit=100').expect(200);
      const projects = await get(bob, '/projects?limit=100').expect(200);
      const tasks = await get(bob, '/tasks?limit=100').expect(200);
      expect(people.body.map((p: Row) => p.name).sort()).toEqual([
        'Bob',
        'Bob Helper',
        'Carol',
      ]);
      expect(projects.body.map((p: Row) => p.id)).toEqual([bobProject.id]);
      expect(tasks.body).toEqual([]);

      // Even asking for Alice's project by ID returns nothing.
      const peek = await get(bob, `/tasks?projectId=${aliceProject.id}`).expect(
        200,
      );
      expect(peek.body).toEqual([]);
    });

    it("can't read, change or delete another account's task", async () => {
      await get(bob, `/tasks/${aliceTask.id}`).expect(404);
      await t
        .http()
        .patch(`/tasks/${aliceTask.id}`)
        .set(bob.auth)
        .send({ title: 'Hacked' })
        .expect(404);
      await t.http().delete(`/tasks/${aliceTask.id}`).set(bob.auth).expect(404);

      const still = await get(alice, `/tasks/${aliceTask.id}`).expect(200);
      expect(still.body.title).toBe('Alice private');
    });

    it("can't attach work to another account's project or people", async () => {
      // Answers match "doesn't exist", so nothing about Alice's data leaks.
      const intoProject = await post(bob, '/tasks', {
        title: 'Sneaky',
        projectId: aliceProject.id,
      }).expect(400);
      expect(intoProject.body.message).toBe(
        'projectId must reference an existing project',
      );

      const assignAlice = await post(bob, '/tasks', {
        title: 'Sneaky',
        projectId: bobProject.id,
        assigneeId: alice.user.id,
      }).expect(400);
      expect(assignAlice.body.message).toBe(
        'assigneeId must reference an existing user',
      );

      await post(bob, '/projects', {
        name: 'Sneaky',
        ownerId: alice.user.id,
      }).expect(400);

      await t
        .http()
        .patch(`/tasks/${aliceTask.id}`)
        .set(alice.auth)
        .send({ assigneeId: bobPerson.id })
        .expect(400);
    });
  });
});
