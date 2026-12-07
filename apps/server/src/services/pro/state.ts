import { createHash, randomBytes } from "node:crypto";
import { chmod, lstat, mkdir, open } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

import lockfile from "proper-lockfile";
import { z } from "zod";

import { readPrivateJson, writePrivateJson } from "../backups/private-files.js";
import { PRO_STATE_DIRECTORY } from "../paths.js";
import { createPrivateStateCodec } from "../private-state-crypto.js";
import { entitlementSchema, hexSecret } from "./contracts.js";
import { cancelled, ProError, proErrorCodes } from "./errors.js";

const credentialsSchema = z
    .strictObject({
        keyHash: z.string().regex(/^(?:[a-f0-9]{64}|[a-f0-9]{128})$/),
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
/** Match a local product key identifier stored by an earlier release. */
export const legacyProDigest = (value: string): string =>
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
            // The Pro API treats the fingerprint as an opaque 32-byte value.
            fingerprint: createHash("sha512")
                .update(
                    JSON.stringify(["stash-pro", 1, installationId, hostId]),
                )
                .digest("hex")
                .slice(0, 64),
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

/** Persist private activation state under the instance key and fence writes with the state lock. */
export const createProStateStore = (
    dataDirectory: string,
    encryptionKey: () => string,
) => {
    if (!isAbsolute(dataDirectory)) throw new ProError("storage_unavailable");
    const directory = join(dataDirectory, PRO_STATE_DIRECTORY);
    const path = join(directory, "state.json");
    const codec = createPrivateStateCodec(
        encryptionKey,
        "stash:pro:activation-state",
    );
    async function prepare() {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const info = await lstat(directory);
        if (!info.isDirectory() || info.isSymbolicLink())
            throw new ProError("storage_unavailable");
        await chmod(directory, 0o700);
    }
    /** Read current sealed state or a validated plaintext record written by an earlier release. */
    const readStored = async (): Promise<{
        state: ProState;
        legacy: boolean;
    } | null> => {
        try {
            const directoryInfo = await lstat(directory);
            if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink())
                throw new ProError("storage_unavailable");
            const info = await lstat(path);
            if (!info.isFile() || info.isSymbolicLink())
                throw new ProError("storage_unavailable");
            const raw = await readPrivateJson(path);
            const legacy = typeof raw !== "string";
            const state = stateSchema.safeParse(legacy ? raw : codec.open(raw));
            if (!state.success) throw new ProError("storage_unavailable");

            return { state: state.data, legacy };
        } catch (error) {
            if (
                error instanceof Error &&
                "code" in error &&
                error.code === "ENOENT"
            )
                return null;
            throw new ProError("storage_unavailable");
        }
    };
    const read = async (): Promise<ProState | null> =>
        (await readStored())?.state ?? null;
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
            const stored = await readStored();
            const state = stored?.state ?? (await initialState());
            const write = () =>
                writePrivateJson(path, codec.seal(state), compromised.signal);

            // Protect a pending activation or confirmed identity before making any service request.
            if (stored?.legacy) await write();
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
};
