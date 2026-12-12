/**
 * @license
 * Copyright (c) 2026 Bradley Hodges. All rights reserved.
 *
 * Portions of this code are derived from `connorgallopo/Tracearr`:
 * Copyright (c) 2025 Connor Gallopo.
 * Licensed under the AGPL-3.0 license.
 *
 * Original source available at: https://github.com/connorgallopo/Tracearr
 *
 * Use of this source code is governed by an AGPL-3.0 license that can be
 * found in the LICENSE file in the root directory of this source tree.
 */

import { pathToFileURL } from "node:url";

import { authorizeServiceAction } from "@repo/database/administration";
import { createJobStore } from "@repo/database/jobs";
import { closeDatabase } from "@repo/database/transaction";
import { config as loadEnvironment } from "dotenv";

import { readConfig } from "./config.js";
import { createDatabaseDependencies } from "./database.js";
import { createDomainJobs } from "./jobs/domain.js";
import { createMarketRunners } from "./jobs/market/adapter.js";
import { createPropertyRunner } from "./jobs/properties/adapter.js";
import { jobRoutes } from "./jobs/routes.js";
import { nextOccurrence } from "./jobs/schedule.js";
import { createJobRuntime } from "./jobs/scheduler.js";
import {
    createAdministratorBoundary,
    createSessionBoundary,
} from "./lib/admin.js";
import { reportCoreFailure } from "./logging.js";
import { startReporting, stopReporting } from "./reporting.js";
import { buildServer } from "./server.js";
import { createBackgroundServices } from "./services/background.js";
import { assertBackupCommandReady } from "./services/backups/jobs.js";
import type { BackupServiceOptions } from "./services/backups/service.js";
import { createInstanceServices } from "./services/composition.js";
import { webHealthy } from "./services/health.js";
import { logoRoutes } from "./services/logos/routes.js";
import { createProIssueReporter } from "./services/notifications/pro-issues.js";
import { entitlementRoutes } from "./services/pro/entitlement-routes.js";
import { propertyRoutes } from "./services/properties/routes.js";
import { reconcileRecoveryFiles } from "./services/recovery/reconcile.js";
import { createRecoveryBackgroundBarrier } from "./services/recovery/startup-background.js";
import { serviceRoutes } from "./services/routes.js";
import { setupRoutes } from "./setup/routes.js";
import { createSetupService } from "./setup/service.js";

/** Start the public service; the container supervisor owns the separate Next process. */
export async function start() {
    loadEnvironment({ quiet: true });
    const config = readConfig();
    const dependencies = createDatabaseDependencies();
    let ready = () => false;
    let snapshot: BackupServiceOptions["snapshot"] = async () => {
        throw new Error("Snapshot runtime is starting");
    };
    const services = createInstanceServices({
        postgresVersion: dependencies.postgresVersion,
        health: async (signal) =>
            ready() && (await webHealthy(config.nextOrigin, signal)),
        reportIssue: createProIssueReporter(),
        snapshot: (operation, signal, context) =>
            snapshot(operation, signal, context),
        report: (event, details) =>
            reportCoreFailure(
                "service.failed",
                event,
                undefined,
                details,
                event === "recovery_failed" ? "error" : "warn",
            ),
    });
    const definitions = [
        ...createDomainJobs({
            ...createMarketRunners(services.pro),
            properties: createPropertyRunner(services.pro),
            merchants: async (context) =>
                (await import("./jobs/merchants/adapter.js")).runMerchants(
                    context,
                    {
                        logos: services.logos,
                    },
                ),
        }),
        ...services.jobs,
    ];
    const store = createJobStore(definitions, nextOccurrence);
    const boundary = createAdministratorBoundary();
    const sessionBoundary = createSessionBoundary();
    const jobs = createJobRuntime({
        store,
        definitions,
        isReady: () => ready(),
    });
    const background = createRecoveryBackgroundBarrier(
        createBackgroundServices(jobs, services.monitor, services.pro),
    );
    const app = await buildServer({
        config,
        dependencies: {
            ...dependencies,
            ...(process.env.STASH_SUPERVISED === "1"
                ? {
                      webReady: (signal: AbortSignal) =>
                          webHealthy(config.nextOrigin, signal),
                  }
                : {}),
            migrate: async (signal, progress) => {
                progress?.({ phase: "recovery" });
                await services.backups.initialize(signal);
                await reconcileRecoveryFiles({ signal });
                await services.recovery.initialize(signal);
                background.reconciled(signal);
                progress?.({ phase: "migrations" });
                await dependencies.migrate(signal, progress);
                await startReporting();
            },
            close: async () => {
                const { closeConfiguredNetwork } = await import(
                    "@repo/network"
                );
                const failures: unknown[] = [];
                for (const close of [
                    services.close,
                    stopReporting,
                    closeConfiguredNetwork,
                    closeDatabase,
                    dependencies.close,
                ]) {
                    try {
                        await close();
                    } catch (error) {
                        failures.push(error);
                    }
                }
                if (failures.length)
                    throw new AggregateError(
                        failures,
                        "Core resources could not close",
                    );
            },
        },
        background,
        setup: setupRoutes({
            service: createSetupService({ pro: services.pro }),
            recovery: services.recovery,
            origin:
                process.env.STASH_INSTANCE_URL ??
                process.env.STASH_PUBLIC_ORIGIN ??
                process.env.NEXTAUTH_URL ??
                "",
        }),
        authenticated: {
            authorize: sessionBoundary.authorize,
            routes: async (scope) => {
                await scope.register(
                    logoRoutes(services.logos, {
                        actor: sessionBoundary.actor,
                    }),
                );
                await scope.register(entitlementRoutes(services.pro));
                await scope.register(
                    propertyRoutes(services.pro, {
                        actor: sessionBoundary.actor,
                    }),
                );
            },
        },
        admin: {
            authorize: boundary.authorize,
            routes: async (scope) => {
                await scope.register(
                    jobRoutes(store, boundary.actor, (command) =>
                        assertBackupCommandReady(
                            command,
                            services.backups.settings,
                        ),
                    ),
                );
                await scope.register(
                    serviceRoutes({
                        ...services,
                        actor: boundary.actor,
                        authorizeAction: authorizeServiceAction,
                    }),
                );
            },
        },
    });
    ready = app.ready;
    snapshot = (operation, signal, context) =>
        app.maintenance.snapshot(operation, signal, {
            excludeRunId: context.runId,
        });
    await app.server.listen({ host: config.host, port: config.port });
    app.lifecycle.start();
    background.start();
    let stopping = false;
    const shutdown = () => {
        if (stopping) return;
        stopping = true;
        const deadline = setTimeout(
            () => process.exit(1),
            config.shutdownTimeoutMs,
        );
        deadline.unref();
        void app.server
            .close()
            .catch((error: unknown) => {
                reportCoreFailure("service.failed", "core_shutdown", error);
                process.exitCode = 1;
            })
            .finally(() => {
                clearTimeout(deadline);
                process.off("SIGTERM", shutdown);
                process.off("SIGINT", shutdown);
            });
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);

    return app;
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    start().catch((error: unknown) => {
        reportCoreFailure("service.failed", "core_start", error);
        process.exitCode = 1;
    });
}
