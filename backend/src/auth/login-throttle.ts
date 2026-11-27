/**
 * Limits failed sign-ins per email: after `maxFailures` failures within
 * `windowMs`, that email is locked until the oldest failure leaves the window.
 *
 * Kept in memory: counts reset when the API restarts, which is acceptable for
 * a single API container. NGINX adds a per-IP limit in front of this.
 */
export class LoginThrottle {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly maxFailures = 5,
    private readonly windowMs = 15 * 60 * 1000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Milliseconds until another attempt is allowed; 0 when allowed now. */
  retryAfterMs(key: string): number {
    const recent = this.recent(key);
    if (recent.length < this.maxFailures) return 0;
    return (
      recent[recent.length - this.maxFailures] + this.windowMs - this.now()
    );
  }

  recordFailure(key: string): void {
    const recent = this.recent(key);
    recent.push(this.now());
    this.failures.set(key, recent);
    if (this.failures.size > 10_000) this.prune();
  }

  reset(key: string): void {
    this.failures.delete(key);
  }

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs;
    const recent = (this.failures.get(key) ?? []).filter((at) => at > cutoff);
    if (recent.length) this.failures.set(key, recent);
    else this.failures.delete(key);
    return recent;
  }

  /** Bounds memory if many different emails are tried. */
  private prune(): void {
    // Deleting from a Map while iterating it is safe in JavaScript.
    for (const key of this.failures.keys()) this.recent(key);
  }
}
