// Server-side pepper resolution for identifier hashing.
//
// The pepper is a deployment secret: it comes from the environment/secret
// manager (`TRUSTPAY_PRIVACY_PEPPER`), never from source. Local development and
// the test suite may run without one (hashing stays one-way but is weaker
// against dictionary attacks on low-entropy identifiers); production fails
// closed instead of silently exporting weakly-hashed identifiers.
//
// Pure module: no `server-only` import so tests can pass an explicit env.

export const PRIVACY_PEPPER_ENV = "TRUSTPAY_PRIVACY_PEPPER";

/** Minimum accepted pepper length in production. */
export const MIN_PRIVACY_PEPPER_LENGTH = 16;

export type PrivacyPepperSource = "environment" | "development-fallback";

export interface PrivacyPepperResolution {
  /** The pepper to pass to `hashIdentifier`, or undefined without one. */
  pepper: string | undefined;
  /** True when a long-enough pepper was supplied. */
  configured: boolean;
  source: PrivacyPepperSource;
}

export class PrivacyConfigError extends Error {
  readonly code = "PRIVACY_PEPPER_MISSING";

  constructor(message: string) {
    super(message);
    this.name = "PrivacyConfigError";
  }
}

function currentEnv(): Record<string, string | undefined> {
  return typeof process === "undefined" ? {} : process.env;
}

/**
 * Resolve the privacy pepper from configuration.
 *
 * - a trimmed `TRUSTPAY_PRIVACY_PEPPER` is used as-is (a short one is rejected
 *   in production);
 * - in production, a missing or too-short pepper throws `PrivacyConfigError`
 *   so an export never runs with a weak hash;
 * - in development/test, a missing pepper returns the documented fallback so
 *   local work keeps running.
 */
export function resolvePrivacyPepper(
  env: Record<string, string | undefined> = currentEnv(),
  nodeEnv: string | undefined = typeof process === "undefined" ? undefined : process.env.NODE_ENV,
): PrivacyPepperResolution {
  const raw = env[PRIVACY_PEPPER_ENV]?.trim() ?? "";
  const production = nodeEnv === "production";

  if (raw.length > 0) {
    if (production && raw.length < MIN_PRIVACY_PEPPER_LENGTH) {
      throw new PrivacyConfigError(
        `${PRIVACY_PEPPER_ENV} must be at least ${MIN_PRIVACY_PEPPER_LENGTH} characters in production`,
      );
    }
    return {
      pepper: raw,
      configured: raw.length >= MIN_PRIVACY_PEPPER_LENGTH,
      source: "environment",
    };
  }

  if (production) {
    throw new PrivacyConfigError(
      `${PRIVACY_PEPPER_ENV} is required in production for identifier hashing`,
    );
  }
  return { pepper: undefined, configured: false, source: "development-fallback" };
}
