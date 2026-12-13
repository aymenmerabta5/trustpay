import { Platform } from "react-native";
import { authClient } from "./auth-client";
import { createHarnessClient, HarnessClientError, type HarnessTransport } from "./harness-protocol";
import { env } from "@repo/config/expo";

function configuredApplicationOrigin(): string {
  const configured = env.EXPO_PUBLIC_API_URL || env.EXPO_PUBLIC_APP_URL;
  if (!configured)
    throw new HarnessClientError("Configure EXPO_PUBLIC_API_URL before using Harness.");
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new HarnessClientError("EXPO_PUBLIC_API_URL is invalid.");
  }
  const loopback =
    url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
  ) {
    throw new HarnessClientError(
      "EXPO_PUBLIC_API_URL must be HTTPS or a loopback development origin.",
    );
  }
  return url.origin;
}

async function nativeHeaders(origin: string, method: "GET" | "POST"): Promise<Headers> {
  const headers = new Headers({ Accept: "application/json, application/x-ndjson" });
  if (method === "POST") headers.set("Content-Type", "application/json");
  if (Platform.OS !== "web") {
    const cookie = await authClient.getCookie();
    if (!cookie) throw new HarnessClientError("Sign in before using Harness.", 401);
    headers.set("Cookie", cookie);
    // Native fetch has no browser origin. Assert the configured application
    // origin so the Next-hosted facade can apply the same CSRF boundary.
    headers.set("Origin", origin);
    headers.set("Sec-Fetch-Site", "same-origin");
  }
  return headers;
}

const transport: HarnessTransport = {
  async request(path, input) {
    const origin = configuredApplicationOrigin();
    if (
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      window.location.origin !== origin
    ) {
      throw new HarnessClientError("Expo web must use the same origin as EXPO_PUBLIC_API_URL.");
    }
    return await fetch(new URL(path, origin).toString(), {
      method: input.method,
      headers: await nativeHeaders(origin, input.method),
      ...(input.body === undefined ? {} : { body: input.body }),
      credentials: "include",
      redirect: "manual",
      signal: input.signal,
    });
  },
};

export const harnessClient = createHarnessClient(transport);
export type {
  HarnessInvokeOptions,
  HarnessInvokeResult,
  HarnessSessionCursor,
} from "./harness-protocol";
