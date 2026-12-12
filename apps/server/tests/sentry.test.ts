import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { getCommonSentryOptions } from "@repo/observability/config";
import { destinationFor } from "@repo/observability/instrumentation";
import {
    captureException,
    init,
    setAttribute,
    setUser,
    startSpan,
} from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";

const DSN = `https://${"a".repeat(32)}@o1.ingest.us.sentry.io/1`;

test("an ordinary checkout has no destination, including in development", (context) => {
    // Exercise the real environment resolution without relying on the developer's dotenv files
    context.mock.property(process, "env", { NODE_ENV: "development" });
    assert.equal(destinationFor("app"), null);
    process.env.STASH_SENTRY_APP_DSN = DSN;
    assert.equal(destinationFor("app")?.release, "stash-app@local");
    assert.equal(destinationFor("core"), null);
    Object.assign(process.env, { NODE_ENV: "production" });
    assert.equal(destinationFor("app"), null);
    process.env.STASH_DIAGNOSTICS_REVISION = "b".repeat(40);
    assert.equal(destinationFor("app")?.release, `stash-app@${"b".repeat(40)}`);
});

test("the installed SDK sends only anonymous Stash envelopes and respects both switches", async () => {
    const reports: string[] = [];
    const permissions = { issues: true, telemetry: true };
    const options = getCommonSentryOptions(
        { dsn: DSN, environment: "development", release: "stash-core@local" },
        "core",
        () => permissions,
        async () => permissions,
        async (url, request) => {
            assert.match(
                url,
                /^https:\/\/o1.ingest.us.sentry.io\/api\/1\/envelope\//,
            );
            reports.push(String(request.body));
            return new Response(null);
        },
    );

    // Use actual profiling, span streaming, scope enrichment and envelope serialisation
    const client = init({
        ...options,
        defaultIntegrations: false,
        integrations: [nodeProfilingIntegration()],
        profileLifecycle: "trace",
        profileSessionSampleRate: 1,
    });
    assert.ok(client);
    try {
        setAttribute("custom", "private-scope");
        setUser({
            id: "private-owner",
            email: "private-email@example.invalid",
        });
        await startSpan(
            {
                op: "job.run",
                name: "private-account",
                attributes: { sql: "private-query" },
            },
            async () => {
                captureException(new TypeError("private-balance"));
                captureException(new Error("Invalid API key private-token"));
                captureException(
                    Object.assign(new Error("private-provider"), {
                        status: 401,
                    }),
                );
                await delay(140);
            },
        );
        await client.flush(3000);
        const types = reports.map(
            (body) => JSON.parse(body.split("\n")[1] ?? "{}").type,
        );
        assert.deepEqual(types.sort(), [
            "event",
            "profile_chunk",
            "span",
            "trace_metric",
        ]);
        assert.doesNotMatch(
            reports.join(""),
            /private-|bradley|@example|Users\/|Users\\|node_modules/,
        );
        assert.match(reports.join(""), /stash.operation.duration/);
        assert.match(reports.join(""), /sentry.test.ts/);

        // A trace can finish before the administrator revokes permission to send it
        reports.length = 0;
        await startSpan({ name: "job.run", op: "job.run" }, async () => {
            await delay(30);
            permissions.telemetry = false;
        });
        captureException(new RangeError("private-data"));
        await client.flush(3000);
        assert.equal(reports.length, 1);
        assert.match(reports[0] ?? "", /RangeError/);

        reports.length = 0;
        permissions.issues = false;
        permissions.telemetry = true;
        captureException(new Error("private"));
        startSpan({ name: "job.run", op: "job.run" }, () => 1);
        await client.flush(3000);
        assert.doesNotMatch(reports.join(""), /"type":"event"/);
        assert.match(reports.join(""), /"type":"span"/);
    } finally {
        await client.close(3000);
    }
});
