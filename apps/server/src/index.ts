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
import { createJobStore } from "@repo/database/jobs";
import { closeDatabase } from "@repo/database/transaction";
import { config as loadEnvironment } from "dotenv";
import { readConfig } from "./config.js";
import { createDatabaseDependencies } from "./database.js";
import { createDomainJobs } from "./jobs/domain.js";
import { jobRoutes } from "./jobs/routes.js";
import { nextOccurrence } from "./jobs/schedule.js";
import { createJobRuntime } from "./jobs/scheduler.js";
import { createAdministratorBoundary } from "./lib/admin.js";
import { buildServer } from "./server.js";

/** Start the public service; the container supervisor owns the separate Next process. */
export async function start() {
    loadEnvironment({ quiet: true });
    const config = readConfig();
    const dependencies = createDatabaseDependencies();
    const definitions = createDomainJobs();
    const store = createJobStore(definitions, nextOccurrence);
    const boundary = createAdministratorBoundary();
    let ready = () => false;
    const jobs = createJobRuntime({
        store,
        definitions,
        isReady: () => ready(),
        report: (event, jobId) =>
            console.error(JSON.stringify({ level: "warn", event, jobId })),
    });
    const app = await buildServer({
        config,
        dependencies: {
            ...dependencies,
            close: async () => {
                const { closeConfiguredNetwork } = await import(
                    "@repo/network"
                );
                await closeConfiguredNetwork();
                await closeDatabase();
                await dependencies.close();
            },
        },
        background: jobs,
        admin: {
            authorize: boundary.authorize,
            routes: jobRoutes(store, boundary.actor),
        },
    });
    ready = () => app.lifecycle.state.ready;
    await app.server.listen({ host: config.host, port: config.port });
    app.lifecycle.start();
    jobs.start();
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
            .catch(() => {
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
    start().catch(() => {
        console.error(
            JSON.stringify({
                level: "error",
                event: "core_start_failed",
                message: "Core failed to start; check server configuration",
            }),
        );
        process.exitCode = 1;
    });
}
