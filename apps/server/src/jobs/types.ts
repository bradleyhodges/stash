import type { JobMetadata, JobResult } from "@repo/database/jobs/types";

export type { JobResult } from "@repo/database/jobs/types";

/** Internal runners receive cooperative cancellation; they never accept request payloads. */
export interface JobDefinition extends JobMetadata {
    run(context: { signal: AbortSignal; runId: string }): Promise<JobResult>;
}
