import type { JobCommand } from "@repo/database/jobs/schema";
import { JobAccessError } from "@repo/database/jobs/types";

import type { JobDefinition } from "../../jobs/types.js";
import type { BackupResult } from "./contracts.js";

/** The generic Jobs editor must enforce the same prerequisite as the Backups panel. */
export async function assertBackupCommandReady(
    command: JobCommand,
    settings: () => Promise<{
        encryption: boolean;
        recoveryKeyId: string | null;
    }>,
): Promise<void> {
    if (
        command.action === "cancel" ||
        command.jobId !== "backups" ||
        (command.action === "configure" && !command.enabled)
    )
        return;
    const current = await settings();
    if (current.encryption && !current.recoveryKeyId)
        throw new JobAccessError(
            "Generate and download a recovery key in Backups before enabling or running encrypted backups",
            409,
        );
}

/** Schedules share the existing editor; capture is internal and never an HTTP runner. */
export function createBackupJob(service: {
    create(
        signal?: AbortSignal,
        context?: { runId?: string },
    ): Promise<BackupResult>;
}): JobDefinition {
    return {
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
            const result = await service.create(signal, { runId });

            return result.warnings.length
                ? {
                      status: "partial",
                      counts: {
                          processed: 1,
                          succeeded: 1,
                          failed: result.warnings.length,
                      },
                      errorCode:
                          result.remote === "failed"
                              ? "provider_unavailable"
                              : "work_failed",
                  }
                : {
                      status: "completed",
                      counts: { processed: 1, succeeded: 1 },
                  };
        },
    };
}
