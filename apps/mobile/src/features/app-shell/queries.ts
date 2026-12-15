import { useQuery } from "@tanstack/react-query";
import { env } from "@repo/config/expo";
import { authClient } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";
import { isMaintenanceProbe } from "./maintenance-model";

/**
 * Session identity for the shell header/menu. The application profile adds the
 * TrustPay role used to decide whether the admin hub is offered; it shares the
 * authenticated query cache with every other `me` consumer.
 */
export function useHeaderIdentity() {
  const { data: session, isPending } = authClient.useSession();
  const application = useQuery(orpc.me.queryOptions({ enabled: Boolean(session?.user) }));
  const role = application.data?.user?.role ?? "user";
  return {
    user: session?.user ?? null,
    isPending,
    role,
    isAdmin: (role === "admin" || role === "superAdmin") && application.data?.user?.banned !== true,
  };
}

/** Application origin the app already talks to (same validation as the API client). */
function applicationOrigin(): string | null {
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
  return null;
}

/**
 * Detect the web proxy's maintenance rewrite without a dedicated status API:
 * `/dashboard` is a non-exempt page whose normal answer is a small auth
 * redirect, while during maintenance the proxy serves the maintenance page.
 * Any failure is treated as "not in maintenance" so an offline or unreachable
 * origin never traps the user behind a maintenance wall.
 */
async function probeMaintenance(origin: string): Promise<boolean> {
  try {
    const response = await fetch(new URL("/dashboard", origin).toString(), {
      headers: { Accept: "text/html" },
      redirect: "manual",
    });
    const body =
      response.status >= 200 && response.status < 300 ? await response.text() : undefined;
    return isMaintenanceProbe({
      status: response.status,
      rewrite: response.headers.get("x-middleware-rewrite"),
      body,
    });
  } catch {
    return false;
  }
}

/**
 * Maintenance status for the root gate. Polls only while maintenance is
 * confirmed so the app recovers by itself once the deployment is back.
 */
export function useMaintenanceStatus() {
  const origin = applicationOrigin();
  return useQuery({
    queryKey: ["shell", "maintenance", origin],
    queryFn: () => (origin ? probeMaintenance(origin) : Promise.resolve(false)),
    enabled: origin !== null,
    staleTime: 60_000,
    retry: 0,
    refetchInterval: (query) => (query.state.data === true ? 60_000 : false),
  });
}
