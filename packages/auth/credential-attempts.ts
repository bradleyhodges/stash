import { createHash } from "node:crypto";
import { isIP } from "node:net";

const WINDOW_MS = 60_000;
const MAX_ACCOUNT_ATTEMPTS = 10;
const MAX_SOURCE_ATTEMPTS = 30;
const MAX_ACTIVE_ATTEMPTS = 4;
const MAX_TRACKED_KEYS = 2_048;

/**
 * Normalize the trusted source address supplied by core.
 *
 * @param forwardedFor - The address core replaces before proxying to the private web process.
 *
 * @returns A normalized IP address or the shared bucket for an invalid address.
 */
export const credentialSource = (forwardedFor: unknown): string =>
    typeof forwardedFor === "string" &&
    forwardedFor.length <= 45 &&
    isIP(forwardedFor)
        ? forwardedFor.toLowerCase()
        : "";

type CredentialAttemptLimit = <Result>(
    username: string,
    forwardedFor: unknown,
    verify: () => Promise<Result>,
) => Promise<Result | null>;

/**
 * Bounds credential lookups and scrypt work in a single web process. Attempt
 * counts expire together and refused requests do not extend the window.
 *
 * @param now - Monotonic time in milliseconds.
 *
 * @returns An admission check that runs the supplied work only within the limits.
 */
export const createCredentialAttemptLimit = (
    now: () => number = () => performance.now(),
): CredentialAttemptLimit => {
    const accounts = new Map<string, number>();
    const sources = new Map<string, number>();
    let resetAt = 0;
    let active = 0;

    return async <Result>(
        username: string,
        forwardedFor: unknown,
        verify: () => Promise<Result>,
    ): Promise<Result | null> => {
        if (active >= MAX_ACTIVE_ATTEMPTS) return null;

        // Expire all per-window counts while retaining in-flight work
        const time = now();
        if (time >= resetAt) {
            accounts.clear();
            sources.clear();
            resetAt = time + WINDOW_MS;
        }

        const source = credentialSource(forwardedFor);
        const account = createHash("sha512").update(username).digest("hex");
        const accountAttempts = accounts.get(account) ?? 0;
        const sourceAttempts = sources.get(source) ?? 0;

        // Refuse new keys at capacity so incoming traffic cannot evict existing limits
        if (
            accountAttempts >= MAX_ACCOUNT_ATTEMPTS ||
            sourceAttempts >= MAX_SOURCE_ATTEMPTS ||
            (!accountAttempts && accounts.size >= MAX_TRACKED_KEYS) ||
            (!sourceAttempts && sources.size >= MAX_TRACKED_KEYS)
        )
            return null;

        // Reserve both counters before awaiting the lookup and password check
        accounts.set(account, accountAttempts + 1);
        sources.set(source, sourceAttempts + 1);
        active += 1;
        try {
            return await verify();
        } finally {
            active -= 1;
        }
    };
};
