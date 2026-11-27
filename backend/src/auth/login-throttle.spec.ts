import { LoginThrottle } from './login-throttle';

describe('LoginThrottle', () => {
  const minute = 60_000;
  let clock: number;
  let throttle: LoginThrottle;

  beforeEach(() => {
    clock = 0;
    throttle = new LoginThrottle(5, 15 * minute, () => clock);
  });

  const fail = (times: number, key = 'a@example.com') => {
    for (let i = 0; i < times; i++) throttle.recordFailure(key);
  };

  it('allows attempts until the fifth failure, then locks', () => {
    fail(4);
    expect(throttle.retryAfterMs('a@example.com')).toBe(0);
    fail(1);
    expect(throttle.retryAfterMs('a@example.com')).toBe(15 * minute);
  });

  it('unlocks once the oldest counted failure leaves the window', () => {
    fail(5);
    clock = 14 * minute;
    expect(throttle.retryAfterMs('a@example.com')).toBe(1 * minute);
    clock = 15 * minute + 1;
    expect(throttle.retryAfterMs('a@example.com')).toBe(0);
  });

  it('counts each email separately, and a success clears the count', () => {
    fail(5);
    expect(throttle.retryAfterMs('b@example.com')).toBe(0);
    throttle.reset('a@example.com');
    expect(throttle.retryAfterMs('a@example.com')).toBe(0);
  });
});
