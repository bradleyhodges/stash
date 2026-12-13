import { configuredFetch } from "@repo/network";
import {
    type LogDetails,
    safeErrorDetails,
} from "@repo/observability/log-record";
import type { Environment } from "../config.js";
import { createMerchantCommunityJobs } from "../jobs/merchants/community.js";
import type { JobDefinition } from "../jobs/types.js";
import { dumpDatabase, validateDatabaseDump } from "./backups/database.js";
import { createBackupJob } from "./backups/jobs.js";
import { privateDirectory } from "./backups/private-files.js";
import {
    type BackupServiceOptions,
    createBackupService,
} from "./backups/service.js";
import { buildInfo } from "./build-info.js";
import {
    createLogoService,
    type LogoIssue,
    type LogoService,
} from "./logos/service.js";
import { createProNetwork } from "./network-policy.js";
import { servicePaths } from "./paths.js";
import { ProError } from "./pro/errors.js";
import { createMetadataProvider } from "./pro/metadata.js";
import { createProMonitor, type ProMonitor } from "./pro/monitor.js";
import {
    createProService,
    type ProService,
    type ProServiceOptions,
} from "./pro/service.js";
import { createRecoveryService } from "./recovery/service.js";

interface InstanceServiceOptions {
    env?: Environment;
    postgresVersion(signal: AbortSignal): Promise<string>;
    snapshot: BackupServiceOptions["snapshot"];
    health: NonNullable<ProServiceOptions["health"]>;
    reportIssue?: ProServiceOptions["reportIssue"];
    report?(
        event:
            | "backup_dump_warning"
            | `logo_${LogoIssue}`
            | "recovery_failed"
            | "merchant_catalogue_kickoff_failed",
        details?: LogDetails,
    ): void;
}

interface InstanceServices {
    pro: ProService;
    monitor: ProMonitor;
    backups: ReturnType<typeof createBackupService>;
    logos: LogoService;
    recovery: ReturnType<typeof createRecoveryService>;
    paths: ReturnType<typeof servicePaths>;
    jobs: JobDefinition[];
    close: () => Promise<void>;
}

/**
 * Composes Core's instance adapters without reading private state or querying the database.
 *
 * @param options - The environment and lifecycle callbacks supplied by Core.
 *
 * @returns The services, their job registrations and the shutdown operation.
 */
export const createInstanceServices = (
    options: InstanceServiceOptions,
): InstanceServices => {
    // Resolve configuration and server metadata before constructing any adapter
    const env = options.env ?? process.env;
    const paths = servicePaths(env);
    const build = buildInfo(env);
    const metadata = createMetadataProvider({
        sourceVersion: build.version,
        sourceCommit: build.commit ?? "development",
        postgresVersion: options.postgresVersion,
    });
    const network = createProNetwork({ dataDirectory: paths.application, env });
    const encryptionKey = (): string => env.STASH_ENCRYPTION_KEY ?? "";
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

    const pro: ProService = {
        ...instancePro,
        /** Refreshes the merchant catalogue after a successful new entitlement confirmation. */
        activate: async (key, signal, settings) => {
            const result = await instancePro.activate(key, signal, settings);
            if (
                result.state !== "active" ||
                env.STASH_MERCHANT_CATALOGUE_ENABLED !== "true"
            )
                return result;

            // Preserve successful activation if the scheduler is temporarily unavailable
            try {
                const { enqueueMerchantCatalogueSync } = await import(
                    "@repo/database/merchants/catalogue"
                );
                await enqueueMerchantCatalogueSync();
            } catch {
                options.report?.("merchant_catalogue_kickoff_failed");
            }

            return result;
        },
        /** Holds both Pro and network writers paused before maintenance can proceed. */
        pause: async (
            settings: { signal?: AbortSignal } = {},
        ): Promise<() => void> => {
            const releaseService = await instancePro.pause(settings);

            try {
                const releaseNetwork = await network.pause(settings);
                let released = false;

                return (): void => {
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
        /** Closes the client even if Pro shutdown fails and retains both errors. */
        close: async (): Promise<void> => {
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

    // Pass deployment overrides through without replacing unset database preferences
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

    // Configure the monitor and recovery paths with the same pause and metadata contracts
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
                        // Clear Core's cached settings after restore because only the web process restarts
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
            // Read configuration only on demand so startup and liveness work before setup
            const { getInstanceConfig } = await import(
                "@repo/database/instance-config"
            );
            return (await getInstanceConfig()).is_logo_contribution_enabled;
        },
        // Keep paying instances opted out of contributions during a temporary entitlement failure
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
        jobs: [
            createBackupJob(backups),
            ...createMerchantCommunityJobs(pro, env),
        ],
        /** Stops recovery first, then closes the adapters it may have been using. */
        close: async (): Promise<void> => {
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
};

/** Reads a strict boolean environment override while preserving an unset value. */
const booleanOverride = (
    env: Environment,
    key: string,
): boolean | undefined => {
    const value = env[key];
    if (value === undefined) return undefined;
    if (value !== "true" && value !== "false")
        throw new Error(`Invalid ${key}`);

    return value === "true";
};
