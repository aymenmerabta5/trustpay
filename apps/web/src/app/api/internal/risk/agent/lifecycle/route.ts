import { handleRiskLifecycleRequest } from "../../../../../../../../../packages/api/src/risk/agent-tools";

// Thin transport for the Harness risk lifecycle callback. The package
// authenticates the callback, reconciles the active run and always
// acknowledges so the harness cannot be wedged.
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  return await handleRiskLifecycleRequest(request);
}
