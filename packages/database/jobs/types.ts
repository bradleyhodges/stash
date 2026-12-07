export {
    JOB_COUNT_KEYS as jobCountKeys,
    JOB_RESULT_ERROR_CODES as jobResultErrorCodes,
};

const JOB_COUNT_KEYS = [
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

const JOB_RESULT_ERROR_CODES = [
    "provider_unavailable",
    "work_failed",
    "remote_archive_too_large",
    "remote_encryption_required",
    "pro_tls_failed",
] as const;

export type JobCountKey = (typeof JOB_COUNT_KEYS)[number];

export type JobCounts = Partial<Record<JobCountKey, number>>;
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

type JobResultErrorCode = (typeof JOB_RESULT_ERROR_CODES)[number];
export type JobErrorCode =
    | JobResultErrorCode
    | "lease_lost"
    | "runtime_stopped"
    | "deadline_exceeded";
export interface JobResult {
    status: JobOutcome;
    counts?: JobCounts;
    errorCode?: JobResultErrorCode;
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
        public readonly code?: "recovery_key_unavailable",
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
