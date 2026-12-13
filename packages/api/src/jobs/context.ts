import { JobError } from "@repo/services/jobs";
import type { JobActor, JobsService } from "@repo/services/jobs";

export interface JobsTransportContext {
  jobActor?: JobActor | null;
}

export type ResolveJobsService<TContext extends JobsTransportContext> = (
  context: TContext,
) => JobsService | Promise<JobsService>;

export function requireJobActor(context: JobsTransportContext): JobActor {
  if (!context.jobActor) throw new JobError("JOB_UNAUTHENTICATED", "Authentication is required");
  return context.jobActor;
}
