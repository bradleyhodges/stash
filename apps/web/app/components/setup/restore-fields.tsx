import { Input } from "@repo/design-system/components/input";
import {
    MAX_RECOVERY_UPLOAD_BYTES,
    type RecoveryInput,
    type RecoveryStatus,
    recoveryInputSchema,
} from "@repo/setup/recovery";
import type { JSX } from "react";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { setupMessage } from "@/lib/setup/client";
import {
    RecoveryRequestError,
    readRecoveryKey,
    recoveryMessage,
} from "@/lib/setup/recovery-client";
import type { useRecovery } from "@/lib/setup/use-recovery";
import { useSetup } from "./context";
import { FieldLabel } from "./form-fields/common";

type InputRef = RefObject<HTMLInputElement | null>;
type RestoreFieldsProps = {
    source: RecoveryStatus["source"];
    awaitingUpload: boolean;
    busy: boolean;
    archive: InputRef;
    product: InputRef;
    keyFile: InputRef;
};

/** Present uncontrolled recovery inputs so keys and archives stay outside React state. */
export const RestoreFields = ({
    source,
    awaitingUpload,
    busy,
    archive,
    product,
    keyFile,
}: RestoreFieldsProps): JSX.Element => {
    const prefix = useId();

    return (
        <div className="flex flex-col gap-4 px-4">
            {source === "upload" ? (
                <div className="flex flex-col gap-1">
                    <FieldLabel id={`${prefix}-archive`} label="Stash backup" />

                    <Input
                        ref={archive}
                        id={`${prefix}-archive`}
                        type="file"
                        accept=".stashbackup,.gz,.tar.gz,application/octet-stream,application/gzip"
                        disabled={busy}
                    />

                    <p className="text-xs text-gray-500">
                        Maximum size: 16 GB.
                    </p>
                </div>
            ) : (
                <div className="flex flex-col gap-1">
                    <FieldLabel
                        id={`${prefix}-product`}
                        label="Stash Pro product key"
                    />

                    <Input
                        ref={product}
                        id={`${prefix}-product`}
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        disabled={busy}
                    />

                    <p className="text-xs text-gray-500">
                        Moving to a different instance? Revoke the previous
                        instance and use a new, unused product key from the same
                        Stash Pro account.
                    </p>
                </div>
            )}

            {!awaitingUpload && (
                <div className="flex flex-col gap-1">
                    <FieldLabel
                        id={`${prefix}-key`}
                        label="Recovery key file"
                        optional
                    />

                    <Input
                        ref={keyFile}
                        id={`${prefix}-key`}
                        type="file"
                        accept=".json,application/json"
                        disabled={busy}
                    />

                    <p className="text-xs text-gray-500">
                        Choose the key file downloaded when encryption was
                        enabled. Leave this blank for an unencrypted backup.
                    </p>
                </div>
            )}
        </div>
    );
};

/** Validate the archive before reading its optional key and normalise the selected recovery source. */
const readRestoreInput = async (
    source: RecoveryStatus["source"],
    file: File | undefined,
    key: File | undefined,
    productKey: string,
): Promise<RecoveryInput> => {
    if (source === "upload") {
        if (!file || file.size === 0)
            throw new RecoveryRequestError("invalid_input");
        if (file.size > MAX_RECOVERY_UPLOAD_BYTES)
            throw new RecoveryRequestError("too_large");
    }

    const encryptionKey = await readRecoveryKey(key);
    const input = recoveryInputSchema.safeParse(
        source === "upload"
            ? { source, encryptionKey, archiveSize: file?.size }
            : { source, encryptionKey, productKey },
    );
    if (!input.success) throw new RecoveryRequestError("invalid_input");

    return input.data;
};

type RestoreDraft = {
    fields: RestoreFieldsProps;
    busy: boolean;
    error: string;
    start: () => Promise<void>;
    refreshAccess: () => Promise<void>;
};

/** Own the draft until admission, preserving selected files across access and progress checks. */
export const useRestoreDraft = (
    source: RecoveryStatus["source"],
    recovery: ReturnType<typeof useRecovery>,
): RestoreDraft => {
    const setup = useSetup();
    const archive = useRef<HTMLInputElement>(null);
    const keyFile = useRef<HTMLInputElement>(null);
    const product = useRef<HTMLInputElement>(null);
    const action = useRef<AbortController | null>(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const awaitingUpload = recovery.operation?.phase === "awaiting_upload";
    const effectiveSource = awaitingUpload ? "upload" : source;
    const busy = pending || recovery.working || recovery.checking;

    useEffect(() => () => action.current?.abort(), []);

    /** Clear secret values only once the service owns the recovery. */
    const clearInputs = (): void => {
        for (const field of [archive, keyFile, product])
            if (field.current) field.current.value = "";
    };

    /** Serialise draft actions and ignore stale key reads and access refreshes after unmount. */
    const run = async (kind: "restore" | "refresh"): Promise<void> => {
        if (busy || action.current) return;
        const controller = new AbortController();
        const { signal } = controller;
        action.current = controller;
        setPending(true);
        setError("");

        try {
            if (kind === "refresh") {
                await setup.refreshStatus(signal);
                if (!signal.aborted) await recovery.refresh();
                return;
            }

            // Snapshot the user's selections before any asynchronous reads or field changes.
            const file = archive.current?.files?.[0];
            const input = await readRestoreInput(
                effectiveSource,
                file,
                awaitingUpload ? undefined : keyFile.current?.files?.[0],
                product.current?.value ?? "",
            );
            if (!signal.aborted)
                await recovery.start(
                    input,
                    setup.status.csrfToken,
                    file,
                    clearInputs,
                );
        } catch (cause) {
            if (!signal.aborted)
                setError(
                    kind === "refresh"
                        ? setupMessage(cause)
                        : recoveryMessage(cause),
                );
        } finally {
            action.current = null;
            // An unmounted draft has no pending state to clear.
            // react-doctor-disable-next-line no-loading-flag-reset-outside-finally
            if (!signal.aborted) setPending(false);
        }
    };

    return {
        fields: {
            source: effectiveSource,
            awaitingUpload,
            busy,
            archive,
            keyFile,
            product,
        },
        busy,
        error,
        start: () => run("restore"),
        refreshAccess: () => run("refresh"),
    };
};
