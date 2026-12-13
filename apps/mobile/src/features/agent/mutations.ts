import {
  harnessClient,
  type HarnessInvokeOptions,
  type HarnessSessionCursor,
} from "@/lib/harness-client";
export function invokeAgent(
  message: string,
  session: HarnessSessionCursor | null,
  options: HarnessInvokeOptions,
) {
  return harnessClient.invoke(message, session, options);
}
export type { HarnessSessionCursor } from "@/lib/harness-client";
