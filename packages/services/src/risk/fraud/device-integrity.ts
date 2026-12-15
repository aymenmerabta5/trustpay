// Device-integrity adapter for the QR fraud detector.
//
// Integrity is server-observed, never client-asserted:
//   - `attested` comes from a verified attestation verdict stored by the
//     backend (device_attestations); a client cannot set it by sending JSON.
//   - emulator/root/hook hints are derived from the request's user agent and
//     platform metadata, which the server sees directly.
//
// Pure module: no `server-only`, DB or network imports.

import type { DeviceIntegritySignals } from "./trust-signals";

export interface DeviceIntegrityInput {
  userAgent?: string | null;
  deviceOs?: string | null;
  /** Only ever supplied by a server-side attestation verifier. */
  attestedVerdict?: boolean | null;
}

const EMULATOR_HINTS = [
  "emulator",
  "sdk_gphone",
  "genymotion",
  "bluestacks",
  "ldplayer",
  "noxplayer",
  "simulator",
  "virtualbox",
];
const ROOT_HINTS = ["magisk", "supersu", "rooted", "lineageos"];
const HOOK_HINTS = ["frida", "xposed", "substrate", "objection"];

function matches(haystack: string, hints: readonly string[]): boolean {
  return hints.some((hint) => haystack.includes(hint));
}

/** Derive integrity signals from request/device metadata. */
export function deriveDeviceIntegrity(input: DeviceIntegrityInput): DeviceIntegritySignals {
  const fingerprint = `${input.userAgent ?? ""} ${input.deviceOs ?? ""}`.toLowerCase();
  return {
    attested: input.attestedVerdict === true,
    emulator: matches(fingerprint, EMULATOR_HINTS),
    rooted: matches(fingerprint, ROOT_HINTS),
    hookDetected: matches(fingerprint, HOOK_HINTS),
  };
}

/** True when any integrity signal failed. */
export function integrityFailed(signals: DeviceIntegritySignals): boolean {
  return signals.emulator || signals.rooted || signals.hookDetected;
}
