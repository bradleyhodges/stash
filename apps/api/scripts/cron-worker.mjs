import { readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { loadEnvFile } from "node:process";
import { CronJob } from "cron";

const requestTimeoutMs = 290_000;

function loadLocalEnvironment() {
    try {
        // Existing process variables take precedence over values in this file.
        loadEnvFile(new URL("../.env", import.meta.url));
    } catch (error) {
        if (
            !error ||
            typeof error !== "object" ||
            !("code" in error) ||
            error.code !== "ENOENT"
        )
            throw error;
    }
}

function isLocalHostname(hostname) {
    return (
        ["127.0.0.1", "[::1]", "localhost"].includes(hostname) ||
        hostname.endsWith(".localhost")
    );
}

function localOrigin() {
    const origin =
        process.env.CRON_ORIGIN ??
        `http://127.0.0.1:${process.env.PORT ?? "3000"}`;
    if (!URL.canParse(origin))
        throw new Error(
            "CRON_ORIGIN must be a valid absolute URL; check CRON_ORIGIN and PORT",
        );
    const url = new URL(origin);
    if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        (url.protocol === "http:" && !isLocalHostname(url.hostname))
    )
        throw new Error(
            "CRON_ORIGIN must be HTTPS, or HTTP on the local machine, without credentials",
        );
    return url;
}

function requestCron(url, secret, signal) {
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    return new Promise((resolve, reject) => {
        const outgoing = request(
            url,
            {
                headers: { authorization: `Bearer ${secret}` },
                method: "GET",
                signal,
                ...(url.protocol === "https:"
                    ? { rejectUnauthorized: !isLocalHostname(url.hostname) }
                    : {}),
            },
            (response) => {
                const status = response.statusCode ?? 0;
                response.resume();
                response.once("end", () => resolve(status));
                response.once("error", reject);
            },
        );
        outgoing.once("error", reject);
        outgoing.end();
    });
}

async function runCron(path, origin, secret, shutdownSignal) {
    const startedAt = Date.now();
    try {
        const status = await requestCron(
            new URL(path, origin),
            secret,
            AbortSignal.any([
                shutdownSignal,
                AbortSignal.timeout(requestTimeoutMs),
            ]),
        );
        if (status < 200 || status >= 300)
            throw new Error(`request failed with status ${status}`);
        console.log(
            `[cron] ${path} completed with ${status} in ${Date.now() - startedAt}ms`,
        );
    } catch (error) {
        if (shutdownSignal.aborted) return;
        throw error;
    }
}

async function main() {
    loadLocalEnvironment();

    if (process.env.VERCEL === "1") {
        console.log("[cron] Vercel deployment detected; using Vercel Cron.");
        return;
    }

    const secret = process.env.CRON_SECRET;
    if (!secret || secret.length < 16)
        throw new Error("CRON_SECRET must contain at least 16 characters");

    const cronConfig = JSON.parse(
        await readFile(new URL("../vercel.json", import.meta.url), "utf8"),
    );
    if (
        !Array.isArray(cronConfig.crons) ||
        !cronConfig.crons.every(
            (cron) =>
                typeof cron?.schedule === "string" &&
                typeof cron?.path === "string" &&
                cron.path.startsWith("/") &&
                !cron.path.startsWith("//"),
        )
    )
        throw new Error("vercel.json contains an invalid cron configuration");

    const origin = localOrigin();
    const shutdownController = new AbortController();
    const jobs = cronConfig.crons.map(({ path, schedule }) =>
        CronJob.from({
            cronTime: schedule,
            name: path,
            onTick: () =>
                runCron(path, origin, secret, shutdownController.signal),
            errorHandler: (error) =>
                console.error(`[cron] ${path} failed:`, error),
            start: false,
            timeZone: "UTC",
            waitForCompletion: true,
        }),
    );

    let stopping;
    const stop = (signal) => {
        if (stopping) return stopping;
        console.log(`[cron] ${signal} received; stopping scheduler.`);
        shutdownController.abort();
        stopping = Promise.all(jobs.map((job) => job.stop()));
        return stopping;
    };
    process.once("SIGINT", () => void stop("SIGINT"));
    process.once("SIGTERM", () => void stop("SIGTERM"));

    for (const [index, job] of jobs.entries()) {
        const config = cronConfig.crons[index];
        console.log(
            `[cron] scheduling ${config.path} at "${config.schedule}" UTC; next run ${job.nextDate().toISO()}`,
        );
        job.start();
    }
}

main().catch((error) => {
    console.error("[cron] scheduler failed to start:", error);
    process.exitCode = 1;
});
