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

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

const RUNNING_VERSION = normalizeVersion(version);
const IMAGE_MANIFEST_PATH = "/app/.build-info.json";

const buildInfoSchema = z.object({
    version: z.string().min(1),
    tag: z.string().min(1),
    commit: z.string().min(1),
    buildDate: z.string().min(1),
});

export interface BuildInfo {
    version: string;
    tag: string;
    commit: string;
    buildDate: string;
}

/**
 * Checks the session before returning process-wide build metadata.
 *
 * @returns Private build information or a safe error when metadata is unavailable.
 */
export const GET = async (): Promise<NextResponse> => {
    try {
        await requireWealthUser();

        // Prefer injected metadata when all four values come from the deployed build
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
                { headers: PRIVATE_HEADERS },
            );

        // Container builds can supply the same metadata through an immutable image manifest
        if (env.DOCKER === "true")
            return NextResponse.json(await readImageManifest(), {
                headers: PRIVATE_HEADERS,
            });

        // Use the build environment when CI or local development runs outside the image
        if (env.CI === "true")
            return NextResponse.json(
                {
                    version: env.VERSION ?? RUNNING_VERSION,
                    tag: env.TAG ?? "ci",
                    commit: env.COMMIT ?? env.GITHUB_SHA ?? "?",
                    buildDate: env.BUILD_DATE ?? new Date().toISOString(),
                } satisfies BuildInfo,
                { headers: PRIVATE_HEADERS },
            );

        if (env.NODE_ENV === "development")
            return NextResponse.json(
                {
                    version: RUNNING_VERSION,
                    tag: "alpha",
                    commit: "?",
                    buildDate: new Date().toISOString(),
                } satisfies BuildInfo,
                { headers: PRIVATE_HEADERS },
            );

        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500, headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error);
    }
};

let manifest: Promise<BuildInfo> | undefined;

/**
 * Shares a validated image manifest among requests for the life of the process.
 *
 * @returns The immutable build information stored in the image.
 *
 * @throws {Error} If the manifest cannot be read or validated.
 */
const readImageManifest = (): Promise<BuildInfo> => {
    manifest ??= fs
        .readFile(IMAGE_MANIFEST_PATH, "utf8")
        .then((content) => buildInfoSchema.parse(JSON.parse(content)))
        .catch((error: unknown) => {
            // Allow a later request to retry a failed read
            manifest = undefined;
            throw error;
        });

    return manifest;
};

/**
 * Keeps internal manifest and filesystem failures in the application log.
 *
 * @param error - The access or metadata failure raised by the route.
 *
 * @returns A private response with a safe message and the appropriate failure status.
 */
const failure = (error: unknown): NextResponse => {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("build_info", error);

    return NextResponse.json(
        { error: "Build information is temporarily unavailable" },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
