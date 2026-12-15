import { handleRiskToolRequest } from "@repo/api/risk/agent-tools";

// Thin transport for the internal risk agent tool gateway. The package owns
// HMAC authentication, run resolution, policy, redaction and step recording;
// this route forwards the request unchanged (the signature covers the exact
// request body). It reads the request, so Next renders it dynamically.
export async function POST(request: Request): Promise<Response> {
  return await handleRiskToolRequest(request);
}
