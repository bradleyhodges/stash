import { createHash } from "node:crypto";
import type { ProIssueNotice } from "@repo/notifications/pro-issues";
import type { ProServiceOptions } from "../pro/service.js";
import { issueSchema } from "../pro/state.js";

const EPISODE_KEY_SCOPE = "stash-pro-issue:v2";
const LEGACY_EPISODE_KEY_SCOPE = "stash-pro-issue:v1";

const LICENSING_CODES = new Set([
    "invalid_credentials",
    "invalid_license",
    "license_revoked",
    "activation_conflict",
]);

interface Options {
    enqueue?: (notice: ProIssueNotice, signal: AbortSignal) => Promise<void>;
}

/**
 * Converts durable Pro episodes into fixed notification categories and opaque deduplication keys.
 *
 * @param options - An optional queue adapter for the notification sink.
 *
 * @returns A reporter that loads the database queue on demand and signals failure so Pro can retry.
 */
export const createProIssueReporter = (
    options: Options = {},
): NonNullable<ProServiceOptions["reportIssue"]> => {
    return async (input, signal) => {
        try {
            signal.throwIfAborted();

            // Validate the episode so its identity remains stable across retries and restarts
            const issue = issueSchema.parse(input);
            const episode = `${issue.code}\0${new Date(issue.since).toISOString()}`;

            // Keep the legacy identity alongside the new one to recognize earlier deliveries
            const key = createHash("sha512")
                .update(`${EPISODE_KEY_SCOPE}\0${episode}`)
                .digest("hex");
            const legacyKey = createHash("sha256")
                .update(`${LEGACY_EPISODE_KEY_SCOPE}\0${episode}`)
                .digest("hex");
            const kind = LICENSING_CODES.has(issue.code)
                ? "licensing"
                : "connectivity";

            // Send only the deduplication keys and category to the queue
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
