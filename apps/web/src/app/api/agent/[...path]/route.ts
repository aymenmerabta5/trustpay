import { handleHarnessFacadeRequest } from "@repo/api/harness";

export async function GET(request: Request): Promise<Response> {
  return await handleHarnessFacadeRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return await handleHarnessFacadeRequest(request);
}
