import { orpcClient } from "@/lib/orpc";
function requestKey(): string {
  const cryptoValue: unknown = Reflect.get(globalThis, "crypto");
  const randomUUID =
    cryptoValue && typeof cryptoValue === "object"
      ? Reflect.get(cryptoValue, "randomUUID")
      : undefined;
  if (typeof randomUUID === "function") {
    const value: unknown = Reflect.apply(randomUUID, cryptoValue, []);
    if (typeof value === "string") return value;
  }
  return [Date.now().toString(36), Math.random().toString(36).slice(2)].join("-");
}
export function enqueueOwnedJob(message: string) {
  return orpcClient.jobs.enqueue({
    jobId: "system.echo",
    requestKey: requestKey(),
    payload: { message },
    maxAttempts: 3,
  });
}
export function cancelOwnedJob(runId: string) {
  return orpcClient.jobs.cancelRun({ runId });
}
