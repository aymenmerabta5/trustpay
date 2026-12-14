/**
 * Pure gate decisions for the mobile biometric unlock gate (Wave 1, A12).
 *
 * No React, storage, or platform imports — the workflow hook and the view
 * consume these helpers so the lock/pass-through policy is unit-testable.
 */

export type BiometricPlatform = "ios" | "android" | "web" | "other";

/**
 * - `available`: device biometric hardware is present and enrolled; the real
 *   prompt can run (requires `expo-local-authentication`, see TODO in
 *   `use-biometric-gate.ts`).
 * - `unavailable`: no usable biometric on this device (no hardware, nothing
 *   enrolled, emulator/simulator, or the local-authentication dependency is
 *   not installed yet). The gate degrades to a tappable fallback screen
 *   instead of locking the signed-in user out.
 * - `unsupported`: web/other platforms, where the app session itself (auth)
 *   is the gate — the biometric screen never shows.
 */
export type BiometricAvailability = "available" | "unavailable" | "unsupported";

export interface BiometricGateInput {
  platform: BiometricPlatform;
  /** True when a session currently exists (canonical authenticated scope). */
  authenticated: boolean;
  /** True once the user unlocked for this app session. */
  unlockedThisSession: boolean;
  availability: BiometricAvailability;
}

/** The gate shows only for authenticated native sessions not yet unlocked. */
export function shouldShowBiometricGate(input: BiometricGateInput): boolean {
  if (!input.authenticated) return false;
  if (input.availability === "unsupported") return false;
  return !input.unlockedThisSession;
}

/** After a background cycle, re-lock only when a real prompt exists. */
export function shouldRelockOnBackground(input: {
  availability: BiometricAvailability;
  wasUnlocked: boolean;
}): boolean {
  return input.availability === "available" && input.wasUnlocked;
}
