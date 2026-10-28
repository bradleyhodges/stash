export const jobCountKeys = [
    "processed",
    "succeeded",
    "failed",
    "pending",
    "deferred",
    "skipped",
    "sent",
    "uncertain",
    "claimed",
] as const;
export type JobCounts = Partial<Record<(typeof jobCountKeys)[number], number>>;
export type JobOutcome =
    | "completed"
    | "deferred"
    | "skipped"
    | "busy"
    | "partial"
    | "failed";
export type JobStatus =
    | "queued"
    | "running"
    | JobOutcome
    | "cancelled"
    | "timed_out"
    | "interrupted";
export type JobErrorCode =
    | "provider_unavailable"
    | "work_failed"
    | "lease_lost"
    | "runtime_stopped"
    | "deadline_exceeded";
export interface JobResult {
    status: JobOutcome;
    counts?: JobCounts;
    errorCode?: "provider_unavailable" | "work_failed";
}
export interface JobMetadata {
    id: string;
    label: string;
    description: string;
    schedule: string;
    timezone: string;
    group: string;
    timeoutMs: number;
    enabled?: boolean;
}
export interface JobClaim {
    id: string;
    jobId: string;
    group: string;
    token: string;
}
export interface JobCompletion {
    status: Exclude<JobStatus, "queued" | "running">;
    counts: JobCounts;
    errorCode?: JobErrorCode;
}
export interface JobStore {
    initialize(): Promise<void>;
    dispatch(): Promise<void>;
    claim(
        owner: string,
        excludedGroups: readonly string[],
    ): Promise<JobClaim | null>;
    renew(
        claim: JobClaim,
    ): Promise<{ owned: boolean; cancelRequested: boolean }>;
    finish(claim: JobClaim, result: JobCompletion): Promise<boolean>;
    prune(): Promise<void>;
}
export class JobAccessError extends Error {
    constructor(
        message: string,
        public readonly status = 400,
    ) {
        super(message);
        this.name = "JobAccessError";
    }
}
export type NextOccurrence = (
    schedule: string,
    timezone: string,
    after: Date,
) => Date;
