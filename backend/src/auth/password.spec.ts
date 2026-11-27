import { hashPassword, verifyPassword } from './password';

jest.setTimeout(30_000);

describe('password hashing', () => {
  it('verifies the right password and rejects a wrong one', async () => {
    const stored = await hashPassword('correct horse battery');
    await expect(verifyPassword('correct horse battery', stored)).resolves.toBe(
      true,
    );
    await expect(verifyPassword('correct horse batterz', stored)).resolves.toBe(
      false,
    );
  });

  it('never stores the password and salts every hash', async () => {
    const first = await hashPassword('same password');
    const second = await hashPassword('same password');
    expect(first).not.toContain('same password');
    expect(first).not.toBe(second);
    expect(first.startsWith('scrypt$131072$8$1$')).toBe(true);
  });

  it('treats a malformed stored hash as a bug, not a failed login', async () => {
    await expect(verifyPassword('x', 'plaintext')).rejects.toThrow(
      'Unsupported password hash format',
    );
  });
});
