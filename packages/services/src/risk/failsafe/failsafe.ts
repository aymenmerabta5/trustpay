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
