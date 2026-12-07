import { configuredFetch } from "@repo/network";
import {
    type LogDetails,
    safeErrorDetails,
} from "@repo/observability/log-record";

import type { Environment } from "../config.js";
import { dumpDatabase, validateDatabaseDump } from "./backups/database.js";
import { createBackupJob } from "./backups/jobs.js";
import { privateDirectory } from "./backups/private-files.js";
import {
    type BackupServiceOptions,
    createBackupService,
} from "./backups/service.js";
import { buildInfo } from "./build-info.js";
import { createLogoService, type LogoIssue } from "./logos/service.js";
import { createProNetwork } from "./network-policy.js";
import { servicePaths } from "./paths.js";
import { ProError } from "./pro/errors.js";
import { createMetadataProvider } from "./pro/metadata.js";
import { createProMonitor } from "./pro/monitor.js";
import { createProService, type ProServiceOptions } from "./pro/service.js";
import { createRecoveryService } from "./recovery/service.js";

interface Options {
    env?: Environment;
    postgresVersion(signal: AbortSignal): Promise<string>;
    snapshot: BackupServiceOptions["snapshot"];
    health: NonNullable<ProServiceOptions["health"]>;
    reportIssue?: ProServiceOptions["reportIssue"];
    report?(
        event: "backup_dump_warning" | `logo_${LogoIssue}` | "recovery_failed",
        details?: LogDetails,
    ): void;
}

function booleanOverride(env: Environment, key: string): boolean | undefined {
    const value = env[key];
    if (value === undefined) return undefined;
    if (value !== "true" && value !== "false")
        throw new Error(`Invalid ${key}`);

    return value === "true";
}

/** Compose production adapters without database access or private-file reads during construction. */
export function createInstanceServices(options: Options) {
    const env = options.env ?? process.env;
    const paths = servicePaths(env);
    const build = buildInfo(env);
    const metadata = createMetadataProvider({
        sourceVersion: build.version,
        sourceCommit: build.commit ?? "development",
        postgresVersion: options.postgresVersion,
    });
    const network = createProNetwork({ dataDirectory: paths.application, env });
    const encryptionKey = () => env.STASH_ENCRYPTION_KEY ?? "";
    const instancePro = createProService({
        dataDirectory: paths.application,
        encryptionKey,
        metadata: (signal) => {
            if (env.NODE_ENV === "production" && !build.commit)
                throw new ProError("service_unconfigured");

            return metadata(signal);
        },
        fetch: network.fetch,
        health: options.health,
        reportIssue: options.reportIssue,
    });
    const pro = {
        ...instancePro,
        async pause(settings: { signal?: AbortSignal } = {}) {
            const releaseService = await instancePro.pause(settings);
            try {
                const releaseNetwork = await network.pause(settings);
                let released = false;

                return () => {
                    if (released) return;
                    released = true;
                    releaseNetwork();
                    releaseService();
                };
            } catch (error) {
                releaseService();
                throw error;
            }
        },
        async close() {
            const failures: unknown[] = [];
            try {
                await instancePro.close();
            } catch (error) {
                failures.push(error);
            }
            try {
                await network.close();
            } catch (error) {
                failures.push(error);
            }
            if (failures.length)
                throw new AggregateError(
                    failures,
                    "Pro resources could not close",
                );
        },
    };
    const encryption = booleanOverride(env, "STASH_BACKUP_ENCRYPTION");
    const remote = booleanOverride(env, "STASH_BACKUP_REMOTE");
    const backups = createBackupService({
        directory: paths.backups,
        storageDirectory: paths.storage,
        applicationDirectory: paths.application,
        encryptionKey,
        overrides: {
            ...(encryption === undefined ? {} : { encryption }),
            ...(remote === undefined ? {} : { remote }),
        },
        manifest: async (signal) => ({
            appVersion: build.version,
            sourceCommit: build.commit,
            postgresVersion: await options.postgresVersion(signal),
        }),
        snapshot: options.snapshot,
        dump: async (output, workingDirectory, signal) => {
            await privateDirectory(paths.application);
            await privateDirectory(paths.storage);
            const result = await dumpDatabase({
                output,
                workingDirectory,
                signal,
                env,
            });
            if (result.hasWarnings) options.report?.("backup_dump_warning");
        },
        validateDump: (input, workingDirectory, signal) =>
            validateDatabaseDump({ input, workingDirectory, signal, env }),
        upload: (backup, path, signal) =>
            pro.uploadBackup(backup, path, signal),
    });
    const monitor = createProMonitor(pro);
    const recovery = createRecoveryService({
        env,
        pro,
        supported: () =>
            env.STASH_SUPERVISED === "1" &&
            process.platform === "linux" &&
            Boolean(process.send && process.connected),
        snapshot: async (operation, signal, context) => {
            const { invalidateInstanceConfig } = await import(
                "@repo/database/instance-config"
            );
            return options.snapshot(
                async (captureSignal) => {
                    try {
                        return await operation(captureSignal);
                    } finally {
                        // Core remains alive across restore; Next's restarted process starts with an empty cache.
                        invalidateInstanceConfig();
                    }
                },
                signal,
                context,
            );
        },
        report: (code, error, context) =>
            options.report?.("recovery_failed", {
                ...safeErrorDetails(error),
                code,
                context,
            }),
    });
    const logos = createLogoService({
        enabled: async () => {
            // Startup and liveness must remain available before configuration secrets are loaded.
            const { getInstanceConfig } = await import(
                "@repo/database/instance-config"
            );
            return (await getInstanceConfig()).is_logo_contribution_enabled;
        },
        // A temporary entitlement-check failure must not opt a paying instance into contributions.
        isPro: async () => Boolean((await pro.getStatus()).instanceId),
        fetch: configuredFetch,
        report: (code, error, context) =>
            options.report?.(`logo_${code}`, {
                ...safeErrorDetails(error),
                code,
                context,
            }),
    });

    return {
        pro,
        monitor,
        backups,
        logos,
        recovery,
        paths,
        jobs: [createBackupJob(backups)],
        async close() {
            const recoveryResult = await Promise.allSettled([recovery.close()]);
            const results = await Promise.allSettled([
                monitor.close(),
                backups.close(),
                pro.close(),
                logos.close(),
            ]);
            const failures = [...recoveryResult, ...results].filter(
                (result) => result.status === "rejected",
            );
            if (failures.length)
                throw new AggregateError(
                    failures.map((result) => result.reason),
                    "Instance services could not close",
                );
        },
    };
}
