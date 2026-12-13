import { JobAccessError } from "@repo/database/jobs/types";
import type { JobCommand } from "@repo/shared/jobs/schema";
import type { createJobRuntime } from "../../jobs/scheduler.js";
import type { JobDefinition } from "../../jobs/types.js";
import type { createMaintenance } from "../../maintenance.js";
import type { BackupResult } from "./contracts.js";
import type { BackupServiceOptions } from "./service.js";

/**
 * Let running imports finish before starting the short user-facing maintenance window.
 *
 * @param jobs - The scheduler that owns this backup and any concurrent imports.
 * @param maintenance - The existing barrier for application writers and web traffic.
 *
 * @returns A snapshot handler that preserves the backup deadline and cancellation signal.
 */
export const createBackupSnapshot =
    (
        jobs: Pick<ReturnType<typeof createJobRuntime>, "pause">,
        maintenance: Pick<ReturnType<typeof createMaintenance>, "snapshot">,
    ): BackupServiceOptions["snapshot"] =>
    async (operation, signal, { runId }) => {
        // Recovery and other callers without a scheduler lease retain their normal admission checks
        if (!runId) return maintenance.snapshot(operation, signal);

        // Keep the web app available while jobs finish, excluding the backup's own lease
        const context = { excludeRunId: runId };
        const resume = await jobs.pause({ ...context, signal });
        try {
            // Hold this pause until maintenance has acquired and released its own writer barriers
            return await maintenance.snapshot(operation, signal, context);
        } finally {
            resume();
        }
    };

/**
 * Require a readable saved recovery key when enabling or running encrypted backups.
 *
 * @param command - The job action requested by an administrator.
 * @param settings - Loads the effective encryption and key state.
 *
 * @throws {JobAccessError} If an encrypted backup may run without a usable key.
 */
export const assertBackupCommandReady = async (
    command: JobCommand,
    settings: () => Promise<{
        encryption: boolean;
        recoveryKeyId: string | null;
        recoveryKeyUnavailable: boolean;
    }>,
): Promise<void> => {
    if (
        command.action === "cancel" ||
        command.jobId !== "backups" ||
        (command.action === "configure" && !command.enabled)
    )
        return;

    // Only commands that may start encrypted work need to read the key status
    const current = await settings();
    if (!current.encryption) return;
    if (current.recoveryKeyUnavailable)
        throw new JobAccessError(
            "The saved backup recovery key could not be read. Check the Backups settings.",
            409,
            "recovery_key_unavailable",
        );
    if (!current.recoveryKeyId)
        throw new JobAccessError(
            "Generate and download a recovery key in Backups before enabling or running encrypted backups",
            409,
        );
};

interface BackupJobService {
    create(
        signal?: AbortSignal,
        context?: { runId?: string },
    ): Promise<BackupResult>;
}

/**
 * Register scheduled backup creation with the core job runner.
 *
 * @param service - Starts a backup within the scheduler's cancellation and run context.
 *
 * @returns The definition consumed by the job scheduler and editor.
 */
export const createBackupJob = (service: BackupJobService): JobDefinition => ({
    id: "backups",
    label: "Backups",
    description:
        "Create a compressed backup, keep the latest five locally and upload when enabled.",
    schedule: "0 3 * * *",
    timezone: "UTC",
    group: "backups",
    timeoutMs: 1_800_000,
    enabled: false,
    async run({ signal, runId }) {
        const { warnings } = await service.create(signal, { runId });

        if (!warnings.length)
            return {
                status: "completed",
                counts: { processed: 1, succeeded: 1 },
            };

        // Preserve local success and report a specific upload restriction when available
        const uploadReason = warnings.find(
            (warning) =>
                warning === "remote_archive_too_large" ||
                warning === "remote_encryption_required" ||
                warning === "pro_tls_failed",
        );
        return {
            status: "partial",
            counts: {
                processed: 1,
                succeeded: 1,
                failed: warnings.length,
            },
            errorCode:
                uploadReason ??
                (warnings.includes("remote_failed")
                    ? "provider_unavailable"
                    : "work_failed"),
        };
    },
});
