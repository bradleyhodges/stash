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

const IDENTITY_BYTES = 32;
const HOST_ID_READ_BYTES = 256;
const LOCK_STALE_MS = 60_000;
const LOCK_UPDATE_MS = 10_000;
const MAX_DATE_TIMESTAMP_MS = 8_640_000_000_000_000;

const HOST_ID_PATHS = [
    "/host/sys/class/dmi/id/product_uuid",
    "/host/etc/machine-id",
] as const;

const CREDENTIALS_SCHEMA = z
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

const STATE_SCHEMA = z.strictObject({
    version: z.literal(1),
    identity: z.strictObject({
        installationId: hexSecret,
        fingerprint: hexSecret,
        fingerprintVersion: z.literal(1),
    }),
    pending: CREDENTIALS_SCHEMA.nullable(),
    active: CREDENTIALS_SCHEMA.extend({
        confirmed: entitlementSchema,
    }).nullable(),
    issue: issueSchema.nullable(),
    issueReported: z.boolean(),
    heartbeatRetryAt: z.number().int().nonnegative().max(MAX_DATE_TIMESTAMP_MS),
    lastCheckedAt: z.iso.datetime({ offset: true }).nullable(),
    retryAt: z.number().int().nonnegative().max(MAX_DATE_TIMESTAMP_MS),
});

export type ProState = z.infer<typeof STATE_SCHEMA>;
export type Credentials = z.infer<typeof CREDENTIALS_SCHEMA>;

type StateWriter<T> = (
    state: ProState,
    write: () => Promise<void>,
    signal: AbortSignal,
) => Promise<T>;

interface ProStateStore {
    read: () => Promise<ProState | null>;
    locked: <T>(operation: StateWriter<T>, signal?: AbortSignal) => Promise<T>;
}

/** Match a local product key identifier stored by an earlier release. */
export const legacyProDigest = (value: string): string =>
    createHash("sha256").update(value).digest("hex");

/** Generate independent secrets for authenticating requests and retrying activation. */
export const newCredentials = (keyHash: string): Credentials => ({
    keyHash,
    credential: randomBytes(IDENTITY_BYTES).toString("hex"),
    activationProof: randomBytes(IDENTITY_BYTES).toString("hex"),
});

/** Create an installation identity only when a locked read confirms there is no saved state. */
const initialState = async (): Promise<ProState> => {
    const installationId = randomBytes(IDENTITY_BYTES).toString("hex");
    let hostId = "";

    // Use the first valid mounted host identifier without relying on a container-local identity
    for (const path of HOST_ID_PATHS) {
        try {
            const file = await open(path, "r");
            try {
                const value = Buffer.alloc(HOST_ID_READ_BYTES);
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
            // A missing host mount leaves the generated installation ID as the fingerprint input
        }
    }

    return {
        version: 1,
        identity: {
            installationId,
            // The Pro API treats the fingerprint as an opaque 32-byte value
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
};

/**
 * Persist private activation state under the instance key and fence writes with the state lock.
 *
 * @param dataDirectory - The absolute persistent application-state root.
 * @param encryptionKey - The existing instance encryption key provider.
 *
 * @returns A read-only snapshot operation and a serialized writer operation.
 *
 * @throws {ProError} If the data directory is relative.
 */
export const createProStateStore = (
    dataDirectory: string,
    encryptionKey: () => string,
): ProStateStore => {
    if (!isAbsolute(dataDirectory)) throw new ProError("storage_unavailable");
    const directory = join(dataDirectory, PRO_STATE_DIRECTORY);
    const path = join(directory, "state.json");
    const codec = createPrivateStateCodec(
        encryptionKey,
        "stash:pro:activation-state",
    );

    /** Create the state directory and restrict its permissions after checking its identity. */
    const prepare = async (): Promise<void> => {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const info = await lstat(directory);
        if (!info.isDirectory() || info.isSymbolicLink())
            throw new ProError("storage_unavailable");
        await chmod(directory, 0o700);
    };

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

            // A plaintext object can be accepted only if it passes the current durable-state schema
            const raw = await readPrivateJson(path);
            const legacy = typeof raw !== "string";
            const state = STATE_SCHEMA.safeParse(
                legacy ? raw : codec.open(raw),
            );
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

    /** Seal legacy values while holding the lock and block further writes if lock ownership is lost. */
    const locked = async <T>(
        operation: StateWriter<T>,
        signal?: AbortSignal,
    ): Promise<T> => {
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
                stale: LOCK_STALE_MS,
                update: LOCK_UPDATE_MS,
                retries: 0,
                onCompromised: () => compromised.abort(),
            });
            cancelled(signal);
            const stored = await readStored();
            const state = stored?.state ?? (await initialState());
            const write = (): Promise<void> =>
                writePrivateJson(path, codec.seal(state), compromised.signal);

            // Protect a pending activation or confirmed identity before making any service request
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
    };

    return { read, locked };
};
