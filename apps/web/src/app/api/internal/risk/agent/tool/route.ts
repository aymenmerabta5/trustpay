import { handleRiskToolRequest } from "../../../../../../../../../packages/api/src/risk/agent-tools";

// Thin transport for the internal risk agent tool gateway. The package owns
// HMAC authentication, run resolution, policy, redaction and step recording;
// this route only fixes the Node runtime and forwards the request unchanged
// (the signature covers the exact request body).
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  return await handleRiskToolRequest(request);
}
