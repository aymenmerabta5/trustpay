// Fail-safe primitives for the risk scoring path.
//
// The scoring path is model + rules. When either stage is unavailable the
// caller must degrade deliberately instead of failing open silently:
//   - a slow score is abandoned inside a latency budget and scored with a
//     caller-supplied degraded value;
//   - a breaker stops hammering a failing dependency and only lets one trial
//     through after the cooldown;
//   - `chooseDegradationMode` turns stage health into one of three modes with
//     an explicit amount cap, so a degraded path can never approve an
//     unbounded payment;
//   - `idempotencyKey` gives retries and degraded re-scores the same stable key
//     for the same logical payment.
//
// Pure module: no `server-only`, database, or network imports.

import { createHash } from "node:crypto";

import { parseInstant } from "../instant";

export type ScoringMode = "full" | "rules_only" | "fail_closed";

export interface ScoringOutcome<T> {
  value: T;
  mode: ScoringMode;
  degraded: boolean;
  elapsedMs: number;
  timedOut: boolean;
}

export interface LatencyBudget {
  p99BudgetMs: number;
}

/**
 * Run `fn` under a latency budget.
 *
 * - Completed within budget: `mode: "full"`, `degraded: false`.
 * - Elapsed time greater than `budgetMs`: `fn`'s value is discarded and
 *   `onTimeout()` is returned with `timedOut: true` and `degraded: true`.
 * - `fn` throws: the error is rethrown. Pass `catchErrors: true` to turn it
 *   into a degraded result instead (`onTimeout()` with `timedOut: false` and
 *   `degraded: true`, using the same `timeoutMode`).
 *
 * `fn` must be synchronous: a returned thenable is a programming error and
 * throws a `TypeError`, because a promise would resolve after the budget was
 * measured and would silently report ~0ms.
 *
 * The timeout outcome's `mode` defaults to `"fail_closed"`; pass
 * `timeoutMode: "rules_only"` when the fallback is a rules-only score.
 * `now` is injectable so tests (and fake clocks) do not depend on wall time.
 */
export function withLatencyBudget<T>(
  fn: () => T,
  options: {
    budgetMs: number;
    onTimeout: () => T;
    now?: () => number;
    timeoutMode?: ScoringMode;
    catchErrors?: boolean;
  },
): ScoringOutcome<T> {
  if (!Number.isFinite(options.budgetMs) || options.budgetMs < 0) {
    throw new RangeError("budgetMs must be a finite non-negative number");
  }
  const now = options.now ?? Date.now;
  const timeoutMode = options.timeoutMode ?? "fail_closed";
  const startedAt = now();

  let value: T;
  try {
    value = fn();
  } catch (error) {
    if (!options.catchErrors) throw error;
    const elapsedMs = Math.max(0, now() - startedAt);
    return {
      value: options.onTimeout(),
      mode: timeoutMode,
      degraded: true,
      elapsedMs,
      timedOut: false,
    };
  }

  if (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as unknown as { then?: unknown }).then === "function"
  ) {
    throw new TypeError("withLatencyBudget is synchronous; await the work before calling it");
  }

  const elapsedMs = Math.max(0, now() - startedAt);
  if (elapsedMs > options.budgetMs) {
    return {
      value: options.onTimeout(),
      mode: timeoutMode,
      degraded: true,
      elapsedMs,
      timedOut: true,
    };
  }
  return { value, mode: "full", degraded: false, elapsedMs, timedOut: false };
}

export type CircuitState = "closed" | "open" | "half_open";

/**
 * Consecutive-failure circuit breaker with an injected clock.
 *
 * closed -> open after `failureThreshold` consecutive failures. While open
 * every call is rejected until `cooldownMs` has elapsed; the breaker then
 * moves to half_open and lets exactly one trial call through. A successful
 * trial closes the breaker, a failed trial reopens it with a fresh cooldown.
 * `recordSuccess` only closes the breaker from `closed` or from a half-open
 * trial in flight: a late success from a call that started before the breaker
 * opened is ignored, so it cannot defeat the breaker.
 */
export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private current: CircuitState = "closed";
  private consecutiveFailures = 0;
  private openedAt: number | null = null;
  private trialInFlight = false;

  constructor(options: { failureThreshold: number; cooldownMs: number; now?: () => number }) {
    if (!Number.isInteger(options.failureThreshold) || options.failureThreshold < 1) {
      throw new RangeError("failureThreshold must be a positive integer");
    }
    if (!Number.isFinite(options.cooldownMs) || options.cooldownMs < 0) {
      throw new RangeError("cooldownMs must be a finite non-negative number");
    }
    this.failureThreshold = options.failureThreshold;
    this.cooldownMs = options.cooldownMs;
    this.now = options.now ?? Date.now;
  }

  /** Whether one more call may run (and, in half_open, claim the single trial). */
  allow(): boolean {
    this.refresh();
    if (this.current === "closed") return true;
    if (this.current === "half_open" && !this.trialInFlight) {
      this.trialInFlight = true;
      return true;
    }
    return false;
  }

  recordSuccess(): void {
    if (this.current === "closed") {
      this.consecutiveFailures = 0;
      return;
    }
    if (this.current === "half_open" && this.trialInFlight) {
      this.current = "closed";
      this.consecutiveFailures = 0;
      this.openedAt = null;
      this.trialInFlight = false;
    }
    // Otherwise (open, or half_open without a claimed trial) this is a late
    // success from an earlier call: ignore it so it cannot defeat the breaker.
  }

  recordFailure(): void {
    if (this.current === "half_open") {
      this.open();
      return;
    }
    if (this.current === "open") {
      // A late failure while open restarts the cooldown rather than extending
      // an already-expired one.
      this.openedAt = this.now();
      return;
    }
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) this.open();
  }

  state(): CircuitState {
    this.refresh();
    return this.current;
  }

  /** Point-in-time view for monitoring; never advances the state machine. */
  snapshot(): {
    state: CircuitState;
    consecutiveFailures: number;
    openedAt: number | null;
    trialInFlight: boolean;
  } {
    this.refresh();
    return {
      state: this.current,
      consecutiveFailures: this.consecutiveFailures,
      openedAt: this.openedAt,
      trialInFlight: this.trialInFlight,
    };
  }

  /** Return to the initial closed state (test isolation / operator reset). */
  reset(): void {
    this.current = "closed";
    this.consecutiveFailures = 0;
    this.openedAt = null;
    this.trialInFlight = false;
  }

  private open(): void {
    this.current = "open";
    this.openedAt = this.now();
    this.trialInFlight = false;
  }

  private refresh(): void {
    if (
      this.current === "open" &&
      this.openedAt !== null &&
      this.now() - this.openedAt >= this.cooldownMs
    ) {
      this.current = "half_open";
      this.trialInFlight = false;
    }
  }
}

export interface DegradationInput {
  amountDzd: number;
  modelHealthy: boolean;
  rulesHealthy: boolean;
  breakerOpen: boolean;
}

export interface DegradationDecision {
  mode: ScoringMode;
  amountCapDzd: number | null;
  reason: string;
}

export const DEFAULT_RULES_ONLY_AMOUNT_CAP_DZD = 50_000;
export const DEFAULT_FAIL_CLOSED_AMOUNT_CAP_DZD = 200_000;

/**
 * Pick the scoring mode from stage health.
 *
 * Priority: rules unhealthy wins (fail closed), then model unhealthy or an
 * open breaker (rules only), otherwise full scoring.
 *
 * `amountCapDzd` is the largest amount the returned mode may handle without
 * escalating:
 *   - full: null (unbounded);
 *   - rules_only: the policy cap (default 50,000 DZD), so a rules-only
 *     fail-open is bounded;
 *   - fail_closed: the review ceiling (default 200,000 DZD). Every amount is
 *     declined, but amounts above the ceiling are hard declines while amounts
 *     at or below it may still enter manual review.
 *
 * A would-be rules_only decision whose amount is above the rules-only cap is
 * escalated to fail_closed here, so bounded fail-open does not depend on the
 * caller checking `amountCapDzd` itself.
 *
 * Rules are the last deterministic line of defence: when they are unhealthy
 * the mode is fail_closed for every amount, never rules_only.
 */
export function chooseDegradationMode(
  input: DegradationInput,
  policy?: { rulesOnlyAmountCapDzd?: number; failClosedAmountDzd?: number },
): DegradationDecision {
  if (!Number.isFinite(input.amountDzd) || input.amountDzd < 0) {
    throw new RangeError("amountDzd must be a finite non-negative number");
  }
  const rulesOnlyCap = policy?.rulesOnlyAmountCapDzd ?? DEFAULT_RULES_ONLY_AMOUNT_CAP_DZD;
  const failClosedCap = policy?.failClosedAmountDzd ?? DEFAULT_FAIL_CLOSED_AMOUNT_CAP_DZD;
  for (const [field, value] of [
    ["rulesOnlyAmountCapDzd", rulesOnlyCap],
    ["failClosedAmountDzd", failClosedCap],
  ] as const) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`${field} must be a finite non-negative number`);
    }
  }

  if (!input.rulesHealthy) {
    return {
      mode: "fail_closed",
      amountCapDzd: failClosedCap,
      reason:
        input.amountDzd > failClosedCap
          ? `rules unhealthy: fail closed; amount above the ${failClosedCap} DZD review ceiling, hard decline`
          : `rules unhealthy: fail closed; amount within the ${failClosedCap} DZD review ceiling`,
    };
  }

  if (input.breakerOpen || !input.modelHealthy) {
    const causes: string[] = [];
    if (input.breakerOpen) causes.push("circuit breaker open");
    if (!input.modelHealthy) causes.push("model unhealthy");
    const cause = causes.join(" and ");
    if (input.amountDzd > rulesOnlyCap) {
      return {
        mode: "fail_closed",
        amountCapDzd: failClosedCap,
        reason:
          input.amountDzd > failClosedCap
            ? `${cause}: amount above the ${rulesOnlyCap} DZD rules-only cap: fail closed; amount above the ${failClosedCap} DZD review ceiling, hard decline`
            : `${cause}: amount above the ${rulesOnlyCap} DZD rules-only cap: fail closed; amount within the ${failClosedCap} DZD review ceiling`,
      };
    }
    return {
      mode: "rules_only",
      amountCapDzd: rulesOnlyCap,
      reason: `${cause}: rules-only with a ${rulesOnlyCap} DZD cap`,
    };
  }

  return { mode: "full", amountCapDzd: null, reason: "all scoring stages healthy" };
}

/**
 * Stable idempotency key for one logical payment.
 *
 * The parts are canonicalised (`occurredAt` to UTC ISO-8601, with zone-less
 * strings read as UTC via `parseInstant`) and hashed as a JSON array, so a
 * `Date` and any ISO string of the same instant produce the same key on every
 * host timezone, while an absent nonce differs from an empty-string nonce.
 */
export function idempotencyKey(parts: {
  subjectId: string;
  amountMinor: number;
  occurredAt: Date | string;
  nonce?: string;
}): string {
  if (typeof parts.subjectId !== "string" || parts.subjectId.length === 0) {
    throw new TypeError("subjectId must be a non-empty string");
  }
  if (!Number.isSafeInteger(parts.amountMinor)) {
    throw new RangeError("amountMinor must be a safe integer");
  }
  if (parts.nonce !== undefined && typeof parts.nonce !== "string") {
    throw new TypeError("nonce must be a string when provided");
  }
  let instant: number;
  try {
    instant = parseInstant(parts.occurredAt).getTime();
  } catch {
    throw new TypeError("occurredAt must be a valid Date or ISO-8601 string");
  }
  const canonical = JSON.stringify([
    parts.subjectId,
    parts.amountMinor,
    new Date(instant).toISOString(),
    parts.nonce ?? null,
  ]);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

// ---------------------------------------------------------------------------
// Async latency budget and rolling p99.
//
// The synchronous `withLatencyBudget` cannot measure a promise: it would report
// ~0ms and silently pass a slow database call. The async variant races the work
// against a timer, and the rolling tracker keeps the p99 of recent decisions so
// a budget is expressed as a tail-latency target, not a single-call guess.
// ---------------------------------------------------------------------------

/** Linear-interpolation percentile (same definition as the drift quantiles). */
export function percentile(values: readonly number[], p: number): number {
  if (!Number.isFinite(p) || p < 0 || p > 1) {
    throw new RangeError("p must be a finite number within [0, 1]");
  }
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * p;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const lowerValue = sorted[lower] as number;
  if (lower === upper) return lowerValue;
  const upperValue = sorted[upper] as number;
  return lowerValue + (upperValue - lowerValue) * (position - lower);
}

/**
 * Rolling window of measured latencies. `p99()` is the tail latency of the last
 * `capacity` decisions, and `withinBudget()` answers whether the p99 target is
 * currently met. Bounded on purpose: a long-lived process must not grow a
 * latency array forever.
 */
export class LatencyTracker {
  private readonly budgetMs: number;
  private readonly capacity: number;
  private readonly samples: number[] = [];

  constructor(options: { budgetMs: number; capacity?: number }) {
    if (!Number.isFinite(options.budgetMs) || options.budgetMs < 0) {
      throw new RangeError("budgetMs must be a finite non-negative number");
    }
    const capacity = options.capacity ?? 500;
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError("capacity must be a positive integer");
    }
    this.budgetMs = options.budgetMs;
    this.capacity = capacity;
  }

  record(elapsedMs: number): void {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return;
    this.samples.push(elapsedMs);
    if (this.samples.length > this.capacity) this.samples.shift();
  }

  count(): number {
    return this.samples.length;
  }

  p50(): number {
    return percentile(this.samples, 0.5);
  }

  p99(): number {
    return percentile(this.samples, 0.99);
  }

  withinBudget(): boolean {
    if (this.samples.length === 0) return true;
    return this.p99() <= this.budgetMs;
  }

  /** Bounded copy of the rolling window for monitoring and tests. */
  snapshot(): { count: number; p50: number; p99: number; budgetMs: number; withinBudget: boolean } {
    return {
      count: this.count(),
      p50: this.p50(),
      p99: this.p99(),
      budgetMs: this.budgetMs,
      withinBudget: this.withinBudget(),
    };
  }

  budgetMsValue(): number {
    return this.budgetMs;
  }

  reset(): void {
    this.samples.length = 0;
  }
}

/**
 * Await `fn` under a latency budget.
 *
 * The work is raced against a timer: a slow call resolves to `onTimeout()` with
 * `timedOut: true` instead of blocking the payment path. The abandoned promise
 * keeps running (JavaScript cannot cancel it), so `fn` must be safe to finish
 * late; callers that need cancellation should pass their own abort-aware work.
 * Errors are rethrown unless `catchErrors` is set, in which case they degrade
 * to `onTimeout()` with `timedOut: false`.
 */
export async function withAsyncLatencyBudget<T>(
  fn: () => Promise<T>,
  options: {
    budgetMs: number;
    onTimeout: () => T | Promise<T>;
    now?: () => number;
    timeoutMode?: ScoringMode;
    catchErrors?: boolean;
    tracker?: LatencyTracker;
  },
): Promise<ScoringOutcome<T>> {
  if (!Number.isFinite(options.budgetMs) || options.budgetMs < 0) {
    throw new RangeError("budgetMs must be a finite non-negative number");
  }
  const now = options.now ?? Date.now;
  const timeoutMode = options.timeoutMode ?? "fail_closed";
  const startedAt = now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const finish = async (
    value: T | Promise<T>,
    degraded: boolean,
    timedOut: boolean,
  ): Promise<ScoringOutcome<T>> => {
    const elapsedMs = Math.max(0, now() - startedAt);
    options.tracker?.record(elapsedMs);
    return {
      value: await value,
      mode: degraded ? timeoutMode : "full",
      degraded,
      elapsedMs,
      timedOut,
    };
  };

  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), options.budgetMs);
  });

  try {
    const raced = await Promise.race([fn().then((value) => ({ value })), timeout]);
    if (raced === "timeout") return await finish(options.onTimeout(), true, true);
    return await finish(raced.value, false, false);
  } catch (error) {
    if (!options.catchErrors) throw error;
    return await finish(options.onTimeout(), true, false);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Sliding-window call limiter for internal risk scoring.
 *
 * The HTTP middleware cannot protect service-to-service calls (wallet,
 * transfer, checkout and lifecycle all invoke the risk port directly), so the
 * guard lives beside the fail-safe runtime and is shared by the process. The
 * window is bounded by `limit` timestamps, and `retryAfterMs` tells a caller
 * how long to back off instead of guessing.
 */
export class SlidingWindowRateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly hits: number[] = [];

  constructor(options: { limit: number; windowMs: number; now?: () => number }) {
    if (!Number.isInteger(options.limit) || options.limit < 1) {
      throw new RangeError("limit must be a positive integer");
    }
    if (!Number.isFinite(options.windowMs) || options.windowMs < 1) {
      throw new RangeError("windowMs must be a finite positive number");
    }
    this.limit = options.limit;
    this.windowMs = options.windowMs;
    this.now = options.now ?? Date.now;
  }

  /** Consume one slot, or report when the oldest slot expires. */
  tryAcquire(): { allowed: boolean; retryAfterMs: number; remaining: number } {
    const now = this.now();
    while (this.hits.length > 0 && now - (this.hits[0] as number) >= this.windowMs) {
      this.hits.shift();
    }
    if (this.hits.length >= this.limit) {
      const oldest = this.hits[0] as number;
      return {
        allowed: false,
        retryAfterMs: Math.max(0, this.windowMs - (now - oldest)),
        remaining: 0,
      };
    }
    this.hits.push(now);
    return { allowed: true, retryAfterMs: 0, remaining: this.limit - this.hits.length };
  }

  snapshot(): { used: number; limit: number; windowMs: number } {
    return { used: this.hits.length, limit: this.limit, windowMs: this.windowMs };
  }

  reset(): void {
    this.hits.length = 0;
  }
}

// ---------------------------------------------------------------------------
// Process-wide fail-safe runtime.
//
// A breaker and a p99 tracker only protect a dependency when every request
// shares the same instance. Constructing them per request resets the failure
// count and the latency window on every call, so the breaker never opens and
// the tail latency is always measured over a single sample. `createRiskFailsafeRuntime`
// owns one breaker + one tracker for a process (or a test), and `run` is the
// single guarded entry point: it records success/failure against the breaker,
// feeds the latency window, and raises the p99 breach callback once per breach
// instead of silently recording the number.
// ---------------------------------------------------------------------------

export interface P99Breach {
  stage: string;
  p99Ms: number;
  budgetMs: number;
  samples: number;
  at: number;
}

export interface FailsafeStageFailure {
  stage: string;
  reason: string;
  timedOut: boolean;
  breakerState: CircuitState;
  elapsedMs: number;
}

export interface FailsafeRuntimeOptions {
  latencyBudgetMs: number;
  breakerFailureThreshold?: number;
  breakerCooldownMs?: number;
  trackerCapacity?: number;
  now?: () => number;
  /** Optional internal rate limit applied to every `run` (payment-path guard). */
  rateLimit?: { limit: number; windowMs: number };
  /** Called once when the rolling p99 first exceeds the budget. */
  onP99Breach?: (breach: P99Breach) => void;
  /** Called once when the rolling p99 returns within budget. */
  onP99Recovered?: (breach: P99Breach) => void;
  /** Called for every guarded-stage failure instead of swallowing it. */
  onStageFailure?: (failure: FailsafeStageFailure) => void;
}

export interface FailsafeStageResult<T> {
  ok: boolean;
  value: T | null;
  timedOut: boolean;
  elapsedMs: number;
  breakerState: CircuitState;
  failureReason: string | null;
}

export interface RiskFailsafeRuntime {
  readonly breaker: CircuitBreaker;
  readonly latency: LatencyTracker;
  /** Guard one stage: breaker admission + async latency budget + outcome recording. */
  run<T>(
    stage: string,
    fn: () => Promise<T>,
    options?: { budgetMs?: number; onTimeout?: () => T | Promise<T> },
  ): Promise<FailsafeStageResult<T>>;
  /** Record an externally measured latency and enforce the p99 budget. */
  noteLatency(stage: string, elapsedMs: number): void;
  snapshot(): {
    breaker: ReturnType<CircuitBreaker["snapshot"]>;
    latency: ReturnType<LatencyTracker["snapshot"]>;
    p99Breaches: number;
    signalFailures: Record<string, number>;
    p99Breached: boolean;
    rateLimited: number;
    rateLimit: ReturnType<SlidingWindowRateLimiter["snapshot"]> | null;
  };
  reset(): void;
}

export function createRiskFailsafeRuntime(options: FailsafeRuntimeOptions): RiskFailsafeRuntime {
  const now = options.now ?? Date.now;
  const breaker = new CircuitBreaker({
    failureThreshold: options.breakerFailureThreshold ?? 5,
    cooldownMs: options.breakerCooldownMs ?? 30_000,
    now,
  });
  const latency = new LatencyTracker({
    budgetMs: options.latencyBudgetMs,
    ...(options.trackerCapacity !== undefined ? { capacity: options.trackerCapacity } : {}),
  });
  const signalFailures: Record<string, number> = {};
  let p99Breaches = 0;
  let p99Breached = false;
  let rateLimited = 0;
  const limiter = options.rateLimit
    ? new SlidingWindowRateLimiter({ ...options.rateLimit, now })
    : null;

  function enforceP99(stage: string): void {
    if (latency.count() === 0) return;
    const within = latency.withinBudget();
    if (!within && !p99Breached) {
      p99Breached = true;
      p99Breaches += 1;
      options.onP99Breach?.({
        stage,
        p99Ms: latency.p99(),
        budgetMs: latency.budgetMsValue(),
        samples: latency.count(),
        at: now(),
      });
    } else if (within && p99Breached) {
      p99Breached = false;
      options.onP99Recovered?.({
        stage,
        p99Ms: latency.p99(),
        budgetMs: latency.budgetMsValue(),
        samples: latency.count(),
        at: now(),
      });
    }
  }

  async function runStage<T>(
    stage: string,
    fn: () => Promise<T>,
    runOptions: { budgetMs?: number; onTimeout?: () => T | Promise<T> } = {},
  ): Promise<FailsafeStageResult<T>> {
    const budgetMs = runOptions.budgetMs ?? latency.budgetMsValue();
    const fail = (
      fields: Omit<FailsafeStageResult<T>, "ok" | "value"> & { failureReason: string },
    ): FailsafeStageResult<T> => {
      const result: FailsafeStageResult<T> = { ok: false, value: null, ...fields };
      options.onStageFailure?.({
        stage,
        reason: result.failureReason ?? `${stage} failed`,
        timedOut: result.timedOut,
        breakerState: result.breakerState,
        elapsedMs: result.elapsedMs,
      });
      return result;
    };

    if (limiter) {
      const admission = limiter.tryAcquire();
      if (!admission.allowed) {
        rateLimited += 1;
        return fail({
          timedOut: false,
          elapsedMs: 0,
          breakerState: breaker.state(),
          failureReason: `rate limit exceeded for ${stage}; retry in ${admission.retryAfterMs} ms`,
        });
      }
    }

    if (!breaker.allow()) {
      return fail({
        timedOut: false,
        elapsedMs: 0,
        breakerState: breaker.state(),
        failureReason: `circuit breaker open for ${stage}`,
      });
    }
    let elapsedMs = 0;
    const startedAt = now();
    try {
      const outcome = await withAsyncLatencyBudget(fn, {
        budgetMs,
        onTimeout: runOptions.onTimeout ?? (() => null as T),
        tracker: latency,
        now,
      });
      elapsedMs = outcome.elapsedMs;
      if (outcome.timedOut) {
        breaker.recordFailure();
        signalFailures[stage] = (signalFailures[stage] ?? 0) + 1;
        enforceP99(stage);
        return fail({
          timedOut: true,
          elapsedMs,
          breakerState: breaker.state(),
          failureReason: `${stage} exceeded the ${budgetMs} ms latency budget`,
        });
      }
      breaker.recordSuccess();
      enforceP99(stage);
      return {
        ok: true,
        value: outcome.value,
        timedOut: false,
        elapsedMs,
        breakerState: breaker.state(),
        failureReason: null,
      };
    } catch (error) {
      elapsedMs = Math.max(0, now() - startedAt);
      latency.record(elapsedMs);
      breaker.recordFailure();
      signalFailures[stage] = (signalFailures[stage] ?? 0) + 1;
      enforceP99(stage);
      return fail({
        timedOut: false,
        elapsedMs,
        breakerState: breaker.state(),
        failureReason: error instanceof Error ? error.message : `${stage} failed`,
      });
    }
  }

  return {
    breaker,
    latency,
    run: runStage,
    noteLatency(stage, elapsedMs) {
      latency.record(elapsedMs);
      enforceP99(stage);
    },
    snapshot() {
      return {
        breaker: breaker.snapshot(),
        latency: latency.snapshot(),
        p99Breaches,
        signalFailures: { ...signalFailures },
        p99Breached,
        rateLimited,
        rateLimit: limiter?.snapshot() ?? null,
      };
    },
    reset() {
      breaker.reset();
      latency.reset();
      limiter?.reset();
      for (const key of Object.keys(signalFailures)) delete signalFailures[key];
      p99Breaches = 0;
      p99Breached = false;
      rateLimited = 0;
    },
  };
}

let sharedRuntime: RiskFailsafeRuntime | null = null;

/**
 * The application singleton: one breaker and one p99 window per process.
 * Callers that need custom policy pass options on the first call; later calls
 * return the already-created instance so request-scoped services cannot reset
 * the state.
 */
export function getRiskFailsafeRuntime(options?: FailsafeRuntimeOptions): RiskFailsafeRuntime {
  if (!sharedRuntime) {
    sharedRuntime = createRiskFailsafeRuntime({
      latencyBudgetMs: 250,
      // A tail-latency breach must be observable by default; callers can
      // replace this with a metrics/notification sink.
      onP99Breach: (breach) => {
        console.warn(JSON.stringify({ scope: "risk-failsafe", event: "p99_breach", ...breach }));
      },
      ...options,
    });
  }
  return sharedRuntime;
}

/** Test-only: drop the singleton so a suite can start from a clean breaker. */
export function resetRiskFailsafeRuntime(): void {
  sharedRuntime = null;
}

/**
 * Stable hold key for one logical payment: replaying the same evaluation
 * derives the same ledger idempotency key instead of a fresh random one.
 */
export function stableHoldKey(parts: {
  subjectId: string;
  amountMinor: number;
  occurredAt: Date | string;
  nonce?: string;
}): string {
  return `risk-hold-${idempotencyKey(parts)}`;
}
