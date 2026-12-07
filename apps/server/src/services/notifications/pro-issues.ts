import { createHash } from "node:crypto";

import type { ProIssueNotice } from "@repo/notifications/pro-issues";

import type { ProServiceOptions } from "../pro/service.js";
import { issueSchema } from "../pro/state.js";

interface Options {
    enqueue?: (notice: ProIssueNotice, signal: AbortSignal) => Promise<void>;
}

/**
 * Translate durable Pro episodes into fixed notification categories and opaque dedupe keys.
 * Imports the database-backed queue only when reporting; construction is safe before setup.
 * Throws a fixed error on failure so Pro retains its pending report for the next check.
 */
export const createProIssueReporter = (
    options: Options = {},
): NonNullable<ProServiceOptions["reportIssue"]> => {
    return async (input, signal) => {
        try {
            signal.throwIfAborted();
            const issue = issueSchema.parse(input);
            const episode = `${issue.code}\0${new Date(issue.since).toISOString()}`;

            // The legacy identity lets the queue recognize deliveries from before the upgrade.
            const key = createHash("sha512")
                .update(`stash-pro-issue:v2\0${episode}`)
                .digest("hex");
            const legacyKey = createHash("sha256")
                .update(`stash-pro-issue:v1\0${episode}`)
                .digest("hex");
            const kind = [
                "invalid_credentials",
                "invalid_license",
                "license_revoked",
                "activation_conflict",
            ].includes(issue.code)
                ? "licensing"
                : "connectivity";

            // Neither licensing credentials nor provider messages cross this boundary.
            const enqueue =
                options.enqueue ??
                (await import("@repo/notifications/pro-issues"))
                    .enqueueProIssue;
            signal.throwIfAborted();
            await enqueue({ key, legacyKey, kind }, signal);
        } catch {
            throw new Error("pro_issue_notification_unavailable");
        }
    };
};
