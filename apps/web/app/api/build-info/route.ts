import fs from "node:fs/promises";
import path from "node:path";
import { DomainError } from "@repo/database/query";
import { normalizeVersion } from "@repo/shared/release-version";
import { NextResponse } from "next/server";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";
import { version } from "../../../../../package.json";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const runningVersion = normalizeVersion(version);

function failure(error: unknown) {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("whats_new", error);

    return NextResponse.json(
        { error: "Release notes state is temporarily unavailable" },
        { status: 503, headers },
    );
}

export interface BuildInfo {
    version: string;
    tag: string;
    commit: string;
    buildDate: string;
}

export async function GET() {
    let buildInfo: BuildInfo;

    try {
        await requireWealthUser();

        // Check to see if we're running in a Docker container
        if (process.env.DOCKER === "true") {
            const filePath = path.join(
                process.cwd(),
                "../../../../../",
                ".build-info.json",
            );
            const content = await fs.readFile(filePath, "utf-8");
            buildInfo = JSON.parse(content);
        } else {
            // Are we running in a CI environment?
            const isCI = process.env.CI === "true";
            if (isCI) {
                // We're running in a CI environment, so we can use the CI environment variables
                buildInfo = {
                    version: process.env.VERSION ?? runningVersion,
                    tag: process.env.TAG ?? "ci",
                    commit: process.env.COMMIT ?? process.env.GITHUB_SHA ?? "?",
                    buildDate:
                        process.env.BUILD_DATE ?? new Date().toISOString(),
                };
            } else {
                // Are we running in a local development environment?
                const isLocal = process.env.NODE_ENV === "development";
                if (isLocal) {
                    // We're running in a local development environment, so we can use the package.json version
                    buildInfo = {
                        version: runningVersion,
                        tag: "alpha",
                        commit: "?",
                        buildDate: new Date().toISOString(),
                    };
                } else {
                    // Return a 500 error
                    return NextResponse.json(
                        { error: "Internal server error" },
                        { status: 500, headers },
                    );
                }
            }
        }

        return NextResponse.json(buildInfo satisfies BuildInfo, { headers });
    } catch (error) {
        return failure(error);
    }
}
