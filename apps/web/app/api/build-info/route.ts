import fs from "node:fs/promises";
import { DomainError } from "@repo/database/query";
import { normalizeVersion } from "@repo/shared/release-version";
import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";
import { version } from "../../../../../package.json";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const runningVersion = normalizeVersion(version);

/** Return safe build-information errors and keep internal diagnostics in the application log. */
const failure = (error: unknown): NextResponse => {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("build_info", error);

    return NextResponse.json(
        { error: "Build information is temporarily unavailable" },
        { status: 503, headers },
    );
};

export interface BuildInfo {
    version: string;
    tag: string;
    commit: string;
    buildDate: string;
}

const buildInfoSchema = z.object({
    version: z.string().min(1),
    tag: z.string().min(1),
    commit: z.string().min(1),
    buildDate: z.string().min(1),
});

let manifest: Promise<BuildInfo> | undefined;

/** Share the immutable image manifest across requests, allowing a failed read to be retried. */
const readImageManifest = (): Promise<BuildInfo> => {
    manifest ??= fs
        .readFile("/app/.build-info.json", "utf8")
        .then((content) => buildInfoSchema.parse(JSON.parse(content)))
        .catch((error: unknown) => {
            manifest = undefined;
            throw error;
        });

    return manifest;
};

/** Check access on every request before returning process-wide build metadata. */
export const GET = async () => {
    try {
        await requireWealthUser();

        const env = process.env;
        if (
            env.APP_VERSION &&
            env.APP_TAG &&
            env.APP_COMMIT &&
            env.APP_BUILD_DATE
        )
            return NextResponse.json(
                {
                    version: env.APP_VERSION,
                    tag: env.APP_TAG,
                    commit: env.APP_COMMIT,
                    buildDate: env.APP_BUILD_DATE,
                } satisfies BuildInfo,
                { headers },
            );

        if (env.DOCKER === "true")
            return NextResponse.json(await readImageManifest(), { headers });

        if (env.CI === "true")
            return NextResponse.json(
                {
                    version: env.VERSION ?? runningVersion,
                    tag: env.TAG ?? "ci",
                    commit: env.COMMIT ?? env.GITHUB_SHA ?? "?",
                    buildDate: env.BUILD_DATE ?? new Date().toISOString(),
                } satisfies BuildInfo,
                { headers },
            );

        if (env.NODE_ENV === "development")
            return NextResponse.json(
                {
                    version: runningVersion,
                    tag: "alpha",
                    commit: "?",
                    buildDate: new Date().toISOString(),
                } satisfies BuildInfo,
                { headers },
            );

        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500, headers },
        );
    } catch (error) {
        return failure(error);
    }
};
