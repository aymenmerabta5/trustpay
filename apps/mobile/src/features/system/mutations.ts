import { Platform } from "react-native";
import { env } from "@repo/config/expo";
import {
  MAINTENANCE_ACCESS_PATH,
  isMaintenanceTokenWellFormed,
  maintenanceOutcomeFromResponse,
  type MaintenanceAccessOutcome,
} from "./model";

/**
 * Application origin used by the mobile HTTP boundary. The maintenance access
 * route validates the request Origin against its own origin, so native callers
 * must assert it explicitly (browsers set it themselves and forbid overrides).
 */
function configuredApplicationOrigin(): string {
  for (const value of [env.EXPO_PUBLIC_API_URL, env.EXPO_PUBLIC_APP_URL]) {
    if (!value) continue;
    try {
      const parsed = new URL(value);
      if (
        (parsed.protocol === "https:" || parsed.protocol === "http:") &&
        !parsed.username &&
        !parsed.password
      ) {
        return parsed.origin;
      }
    } catch {}
  }
  throw new Error("EXPO_PUBLIC_API_URL must be a trusted HTTP(S) API URL");
}

function accessHeaders(origin: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "text/html,application/json",
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (Platform.OS !== "web") headers.Origin = origin;
  return headers;
}

/**
 * Posts the administrator token to the same route the web maintenance form
 * uses, through the mobile HTTP boundary. The token is never logged and the
 * response body is not inspected: the route answers with a redirect on success
 * and with a JSON error status otherwise.
 */
export async function submitMaintenanceAccess(token: string): Promise<MaintenanceAccessOutcome> {
  if (!isMaintenanceTokenWellFormed(token)) return { kind: "invalid" };
  let origin: string;
  try {
    origin = configuredApplicationOrigin();
  } catch {
    return { kind: "unavailable" };
  }
  try {
    const response = await fetch(new URL(MAINTENANCE_ACCESS_PATH, origin).toString(), {
      method: "POST",
      headers: accessHeaders(origin),
      body: "token=" + encodeURIComponent(token),
      credentials: "include",
      redirect: "manual",
    });
    return maintenanceOutcomeFromResponse(response.status, response.type);
  } catch {
    return { kind: "network" };
  }
}
