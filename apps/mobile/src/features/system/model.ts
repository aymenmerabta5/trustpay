export const MAINTENANCE_ACCESS_PATH = "/maintenance/access";
export const MAINTENANCE_TOKEN_MIN_LENGTH = 32;
export const MAINTENANCE_TOKEN_MAX_LENGTH = 512;

export type MaintenanceAccessOutcome =
  | { kind: "success" }
  | { kind: "invalid" }
  | { kind: "rate-limited" }
  | { kind: "unavailable" }
  | { kind: "inactive" }
  | { kind: "network" }
  | { kind: "error"; status: number };

export function isMaintenanceTokenWellFormed(token: string): boolean {
  return (
    token.length >= MAINTENANCE_TOKEN_MIN_LENGTH && token.length <= MAINTENANCE_TOKEN_MAX_LENGTH
  );
}

/**
 * Maps the access response to a user-visible outcome. The web route answers a
 * valid token with a 303 redirect (an opaque redirect in browsers) and rejects
 * invalid or throttled attempts with a JSON error status.
 */
export function maintenanceOutcomeFromResponse(
  status: number,
  type: string,
): MaintenanceAccessOutcome {
  if (type === "opaqueredirect") return { kind: "success" };
  if (status === 0) return { kind: "network" };
  if (status >= 200 && status < 400) return { kind: "success" };
  if (status === 403) return { kind: "invalid" };
  if (status === 429) return { kind: "rate-limited" };
  if (status === 503) return { kind: "unavailable" };
  if (status === 404) return { kind: "inactive" };
  return { kind: "error", status };
}
