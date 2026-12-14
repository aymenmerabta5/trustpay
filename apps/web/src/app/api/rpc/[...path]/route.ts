import { BodyLimitPlugin, RPCHandler } from "@orpc/server/fetch";
import {
  appRouter,
  applyApiContextResponseHeaders,
  createContext,
  rejectUnsafeOrpcRequest,
} from "@repo/api";

const MAX_ORPC_BODY_BYTES = 15728640;

function toStandardApiRequest(request: Request): Request {
  const body = request.body;
  const init: RequestInit & { duplex?: "half" } = {
    method: request.method,
    headers: request.headers,
    body,
    signal: request.signal,
  };
  // Node requires duplex for stream bodies. Keep the original stream unconsumed.
  if (body !== null) init.duplex = "half";
  return new Request(request.url, init);
}

const rpcHandler = new RPCHandler(appRouter, {
  plugins: [new BodyLimitPlugin({ maxBodySize: MAX_ORPC_BODY_BYTES })],
});

async function handle(request: Request): Promise<Response> {
  const requestBoundaryRejection = rejectUnsafeOrpcRequest(request);
  if (requestBoundaryRejection) return requestBoundaryRejection;
  const context = await createContext(request.headers);
  const rpcResult = await rpcHandler.handle(toStandardApiRequest(request), {
    prefix: "/api/rpc",
    context,
  });
  if (!rpcResult.matched) return new Response("Not found", { status: 404 });
  const response = applyApiContextResponseHeaders(rpcResult.response, context);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
