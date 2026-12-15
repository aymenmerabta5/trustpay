import { handleRiskLifecycleRequest } from "@repo/api/risk/agent-tools";

// Thin transport for the Harness risk lifecycle callback. The package
// authenticates the callback, reconciles the active run and always
// acknowledges so the harness cannot be wedged. The handler reads the request,
// so Next renders it dynamically; no route segment config is needed.
export async function POST(request: Request): Promise<Response> {
  return await handleRiskLifecycleRequest(request);
}
