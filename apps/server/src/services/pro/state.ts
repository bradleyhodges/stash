import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
    chmod,
    lstat,
    mkdir,
    open,
    readFile,
    rename,
    rm,
} from "node:fs/promises";
import { isAbsolute, join } from "node:path";

import lockfile from "proper-lockfile";
import { z } from "zod";

import { PRO_STATE_DIRECTORY } from "../paths.js";
import { entitlementSchema, hexSecret } from "./contracts.js";
import { cancelled, ProError, proErrorCodes } from "./errors.js";

const credentialsSchema = z
    .strictObject({
        keyHash: hexSecret,
        credential: hexSecret,
        activationProof: hexSecret,
    })
    .refine((value) => value.credential !== value.activationProof);
export const issueSchema = z.strictObject({
    code: z.enum(proErrorCodes),
    retryable: z.boolean(),
    since: z.iso.datetime({ offset: true }),
});
export type ProIssue = z.infer<typeof issueSchema>;
const stateSchema = z.strictObject({
    version: z.literal(1),
    identity: z.strictObject({
        installationId: hexSecret,
        fingerprint: hexSecret,
        fingerprintVersion: z.literal(1),
    }),
    pending: credentialsSchema.nullable(),
    active: credentialsSchema
        .extend({ confirmed: entitlementSchema })
        .nullable(),
    issue: issueSchema.nullable(),
    issueReported: z.boolean(),
    heartbeatRetryAt: z.number().int().nonnegative().max(8_640_000_000_000_000),
    lastCheckedAt: z.iso.datetime({ offset: true }).nullable(),
    retryAt: z.number().int().nonnegative().max(8_640_000_000_000_000),
});
export type ProState = z.infer<typeof stateSchema>;
export type Credentials = z.infer<typeof credentialsSchema>;
export const digest = (value: string) =>
    createHash("sha256").update(value).digest("hex");
export function newCredentials(keyHash: string): Credentials {
    return {
        keyHash,
        credential: randomBytes(32).toString("hex"),
        activationProof: randomBytes(32).toString("hex"),
    };
}

async function initialState(): Promise<ProState> {
    const installationId = randomBytes(32).toString("hex");
    let hostId = "";
    for (const path of [
        "/host/sys/class/dmi/id/product_uuid",
        "/host/etc/machine-id",
    ]) {
        try {
            const file = await open(path, "r");
            try {
                const value = Buffer.alloc(256);
                const { bytesRead } = await file.read(
                    value,
                    0,
                    value.length,
                    0,
                );
                const candidate = value
                    .subarray(0, bytesRead)
                    .toString("utf8")
                    .trim();
                if (/^[a-zA-Z0-9-]{8,128}$/.test(candidate)) {
                    hostId = candidate;
                    break;
                }
            } finally {
                await file.close();
            }
        } catch {
            /* Optional mounted host identity; the persisted install ID is the fallback. */
        }
    }

    return {
        version: 1,
        identity: {
            installationId,
            fingerprint: digest(
                JSON.stringify(["stash-pro", 1, installationId, hostId]),
            ),
            fingerprintVersion: 1,
        },
        pending: null,
        active: null,
        issue: null,
        issueReported: false,
        heartbeatRetryAt: 0,
        lastCheckedAt: null,
        retryAt: 0,
    };
}

/** Atomic, private instance state; a compromised lock prevents further writes. */
export function createProStateStore(dataDirectory: string) {
    if (!isAbsolute(dataDirectory)) throw new ProError("storage_unavailable");
    const directory = join(dataDirectory, PRO_STATE_DIRECTORY);
    const path = join(directory, "state.json");
    async function prepare() {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const info = await lstat(directory);
        if (!info.isDirectory() || info.isSymbolicLink())
            throw new ProError("storage_unavailable");
        await chmod(directory, 0o700);
    }
    async function read(): Promise<ProState | null> {
        try {
            const directoryInfo = await lstat(directory);
            if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink())
                throw new ProError("storage_unavailable");
            const info = await lstat(path);
            if (!info.isFile() || info.isSymbolicLink() || info.size > 16_384)
                throw new ProError("storage_unavailable");
            const state = stateSchema.safeParse(
                JSON.parse(await readFile(path, "utf8")),
            );
            if (!state.success) throw new ProError("storage_unavailable");

            return state.data;
        } catch (error) {
            if (
                error instanceof Error &&
                "code" in error &&
                error.code === "ENOENT"
            )
                return null;
            throw new ProError("storage_unavailable");
        }
    }
    async function locked<T>(
        operation: (
            state: ProState,
            write: () => Promise<void>,
            signal: AbortSignal,
        ) => Promise<T>,
        signal?: AbortSignal,
    ): Promise<T> {
        cancelled(signal);
        let release: (() => Promise<void>) | undefined;
        const compromised = new AbortController();
        let outcome: { ok: true; value: T } | { ok: false; error: ProError } = {
            ok: false,
            error: new ProError("storage_unavailable"),
        };
        try {
            await prepare();
            release = await lockfile.lock(path, {
                realpath: false,
                stale: 60_000,
                update: 10_000,
                retries: 0,
                onCompromised: () => compromised.abort(),
            });
            cancelled(signal);
            const state = (await read()) ?? (await initialState());
            async function write() {
                if (compromised.signal.aborted)
                    throw new ProError("storage_unavailable");
                const temporary = join(directory, `.state-${randomUUID()}.tmp`);
                try {
                    const file = await open(temporary, "wx", 0o600);
                    try {
                        await file.writeFile(JSON.stringify(state));
                        await file.sync();
                    } finally {
                        await file.close();
                    }
                    if (compromised.signal.aborted)
                        throw new ProError("storage_unavailable");
                    await rename(temporary, path);
                    if (process.platform !== "win32") {
                        const folder = await open(directory, "r");
                        try {
                            await folder.sync();
                        } finally {
                            await folder.close();
                        }
                    }
                } finally {
                    await rm(temporary, { force: true });
                }
            }
            const value = await operation(
                state,
                write,
                AbortSignal.any([
                    compromised.signal,
                    ...(signal ? [signal] : []),
                ]),
            );
            outcome = { ok: true, value };
        } catch (error) {
            const safe = compromised.signal.aborted
                ? new ProError("storage_unavailable")
                : error instanceof ProError
                  ? error
                  : error instanceof Error &&
                      "code" in error &&
                      error.code === "ELOCKED"
                    ? new ProError("busy")
                    : new ProError("storage_unavailable");
            outcome = { ok: false, error: safe };
        } finally {
            if (release && !compromised.signal.aborted) {
                try {
                    await release();
                } catch {
                    if (outcome.ok)
                        outcome = {
                            ok: false,
                            error: new ProError("storage_unavailable"),
                        };
                }
            }
        }
        if (!outcome.ok) throw outcome.error;

        return outcome.value;
    }

    return { read, locked };
}
