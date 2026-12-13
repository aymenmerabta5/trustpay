import "server-only";
import { randomBytes } from "node:crypto";
import { createJobsService, JobError } from "@repo/services/jobs";
import { postgresJobsAdapter } from "../adapters/jobs/postgres";
import { cronJobScheduleCalculator } from "../adapters/jobs/schedule-calculator";
import type { ApiContext } from "../context";

function leaseDurationMs(): number {
  const value = Number(process.env.JOB_LEASE_MS ?? "30000");
  if (!Number.isInteger(value) || value < 3000 || value > 900000) {
    throw new JobError("JOB_INVALID_RETRY_POLICY", "JOB_LEASE_MS is outside safe bounds");
  }
  return value;
}

export function createJobsServiceForRequest(_context: ApiContext) {
  return createJobsService({
    persistence: postgresJobsAdapter,
    scheduleCalculator: cronJobScheduleCalculator,
    leaseTokens: { create: () => randomBytes(32).toString("base64url") },
    leaseDurationMs: leaseDurationMs(),
  });
}
