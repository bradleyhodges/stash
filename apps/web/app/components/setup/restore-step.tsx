"use client";

import { Input } from "@repo/design-system/components/input";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import {
    MAX_RECOVERY_UPLOAD_BYTES,
    type RecoveryStatus,
    recoveryFinished,
    recoveryInputSchema,
} from "@repo/setup/recovery";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { useSetupStore } from "@/app/state/setup";
import { setupMessage } from "@/lib/setup/client";
import {
    RecoveryRequestError,
    readRecoveryKey,
    recoveryFailureMessage,
    recoveryMessage,
} from "@/lib/setup/recovery-client";
import { useRecovery } from "@/lib/setup/use-recovery";

import { useSetup } from "./context";
import { FieldLabel } from "./form-fields/common";
import { SetupHeading, SetupSubHeading } from "./heading";

const phaseText: Record<RecoveryStatus["phase"], string> = {
    awaiting_upload: "Choose your backup to finish uploading it.",
    receiving: "Uploading your backup…",
    downloading: "Downloading your current Stash Pro backup…",
    validating: "Checking the backup and recovery key…",
    restoring: "Restoring your accounts and files…",
    cancelling: "Cancelling recovery safely…",
    completed: "Your backup has been restored.",
    failed: "The backup could not be restored.",
    cancelled: "Recovery was cancelled.",
};

/** Restore the existing accounts; never create a replacement administrator or sign in with backup secrets. */
export const RestoreStep = ({ source }: { source: "upload" | "pro" }) => {
    const setup = useSetup();
    const available = setup.status.recoveryAvailable;
    const recovery = useRecovery(available);
    const prefix = useId();
    const archive = useRef<HTMLInputElement>(null);
    const keyFile = useRef<HTMLInputElement>(null);
    const product = useRef<HTMLInputElement>(null);
    const [inputError, setInputError] = useState("");
    const [readingKey, setReadingKey] = useState(false);
    const [refreshingAccess, setRefreshingAccess] = useState(false);
    const accessRefresh = useRef<AbortController | null>(null);
    useEffect(() => () => accessRefresh.current?.abort(), []);
    const operation = recovery.operation;
    const active = !!operation && !recoveryFinished(operation);
    const awaitingUpload = operation?.phase === "awaiting_upload";
    const effectiveSource = awaitingUpload ? "upload" : source;
    const busy =
        readingKey || refreshingAccess || recovery.working || recovery.checking;
    const back = (): void =>
        useSetupStore.setState({
            currentStep: 1,
            transitionDirection: "back",
            hideFooter: true,
            hideStepper: true,
        });

    /** Clear sensitive DOM values as soon as the service confirms admission. */
    const clearInputs = (): void => {
        if (product.current) product.current.value = "";
        if (keyFile.current) keyFile.current.value = "";
        if (archive.current) archive.current.value = "";
    };

    /** Refresh expired setup access without losing the selected files or hiding failures. */
    const refreshAccess = async (): Promise<void> => {
        if (accessRefresh.current) return;
        const controller = new AbortController();
        accessRefresh.current = controller;
        setRefreshingAccess(true);
        setInputError("");
        try {
            await setup.refreshStatus(controller.signal);
            if (!controller.signal.aborted) await recovery.refresh();
        } catch (cause) {
            if (!controller.signal.aborted) setInputError(setupMessage(cause));
        } finally {
            if (accessRefresh.current === controller)
                accessRefresh.current = null;
            if (!controller.signal.aborted) setRefreshingAccess(false);
        }
    };
    const start = async (): Promise<void> => {
        if (busy || (active && !awaitingUpload)) return;
        setInputError("");
        setReadingKey(true);
        try {
            const file = archive.current?.files?.[0];
            if (
                effectiveSource === "upload" &&
                (!file ||
                    file.size < 1 ||
                    file.size > MAX_RECOVERY_UPLOAD_BYTES)
            )
                throw new RecoveryRequestError(
                    file && file.size > MAX_RECOVERY_UPLOAD_BYTES
                        ? "too_large"
                        : "invalid_input",
                );
            const encryptionKey = awaitingUpload
                ? ""
                : await readRecoveryKey(keyFile.current?.files?.[0]);
            const input = recoveryInputSchema.safeParse(
                effectiveSource === "upload"
                    ? {
                          source: "upload",
                          encryptionKey,
                          archiveSize: file?.size,
                      }
                    : {
                          source: "pro",
                          encryptionKey,
                          productKey: product.current?.value ?? "",
                      },
            );
            if (!input.success) throw new RecoveryRequestError("invalid_input");
            await recovery.start(
                input.data,
                setup.status.csrfToken,
                file,
                clearInputs,
            );
        } catch (cause) {
            setInputError(recoveryMessage(cause));
        } finally {
            setReadingKey(false);
        }
    };

    if (!available)
        return (
            <div className="flex flex-col gap-4 px-8 py-6 pb-10">
                <div className="flex flex-col px-4 pt-3 pb-6">
                    <SetupHeading>Restore a backup</SetupHeading>
                    <SetupSubHeading>
                        Backup restoration is not available on this instance
                        yet. Your instance has not been changed.
                    </SetupSubHeading>
                </div>
                <Button type="button" variant="secondary" onClick={back}>
                    Go back
                </Button>
            </div>
        );
    if (operation?.phase === "completed")
        return (
            <div className="flex flex-col gap-4 px-8 py-6 pb-10">
                <div className="flex flex-col px-4 pt-3 pb-6">
                    <SetupHeading>Your Stash is restored</SetupHeading>
                    <SetupSubHeading>
                        Sign in with an account and password from your original
                        instance.
                    </SetupSubHeading>
                </div>
                <Link href="/auth" className="text-sm text-primary underline">
                    Sign in to your restored Stash
                </Link>
            </div>
        );
    return (
        <div className="flex flex-col gap-4 px-8 py-6 pb-10">
            <div className="flex flex-col px-4 pt-3 pb-6">
                <SetupHeading>
                    {source === "pro"
                        ? "Restore from Stash Pro"
                        : "Restore a backup"}
                </SetupHeading>
                <SetupSubHeading>
                    {source === "pro"
                        ? "Restore your current Stash Pro backup, then sign in with your original account."
                        : "Choose a Stash backup to restore your existing accounts and files."}
                </SetupSubHeading>
            </div>
            {(!active || awaitingUpload) && !recovery.checking && (
                <div className="flex flex-col gap-4 px-4">
                    {effectiveSource === "upload" ? (
                        <div className="flex flex-col gap-1">
                            <FieldLabel
                                id={`${prefix}-archive`}
                                label="Stash backup"
                            />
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
                                Moving to a different instance? Revoke the
                                previous instance and use a new, unused product
                                key from the same Stash Pro account.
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
                                Choose the key file downloaded when encryption
                                was enabled. Leave this blank for an unencrypted
                                backup.
                            </p>
                        </div>
                    )}
                </div>
            )}
            {(operation || recovery.checking || recovery.working) && (
                <div role="status" className="flex flex-col gap-2 px-4 text-sm">
                    <span className="flex items-center gap-2">
                        {(active || busy) && <Spinner className="size-4" />}
                        {recovery.checking
                            ? "Checking recovery progress…"
                            : recovery.working && awaitingUpload
                              ? "Uploading your backup…"
                              : operation
                                ? phaseText[operation.phase]
                                : "Starting recovery…"}
                    </span>
                    {operation?.totalBytes !== undefined &&
                        operation.bytesReceived !== undefined &&
                        ["receiving", "downloading"].includes(
                            operation.phase,
                        ) && (
                            <progress
                                aria-label="Backup transfer progress"
                                value={operation.bytesReceived}
                                max={operation.totalBytes}
                                className="h-2 w-full"
                            />
                        )}
                </div>
            )}
            {(inputError ||
                recovery.error ||
                operation?.phase === "failed") && (
                <p role="alert" className="px-4 text-sm text-red-700">
                    {inputError ||
                        recovery.error ||
                        recoveryFailureMessage(operation?.errorCode)}
                </p>
            )}
            <div className="flex flex-wrap gap-2 px-4">
                {(!active || awaitingUpload) && (
                    <Button
                        type="button"
                        variant="primary"
                        disabled={
                            busy ||
                            recovery.uncertain ||
                            operation?.errorCode === "recovery_required"
                        }
                        onClick={() => {
                            void start();
                        }}
                    >
                        {awaitingUpload ? "Upload backup" : "Restore backup"}
                    </Button>
                )}
                {active && (
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={operation.phase === "cancelling"}
                        onClick={() => {
                            void recovery.cancel();
                        }}
                    >
                        Cancel recovery
                    </Button>
                )}
                <Button
                    type="button"
                    variant="secondary"
                    disabled={recovery.checking}
                    onClick={() => {
                        void recovery.refresh();
                    }}
                >
                    Check progress
                </Button>
                {!active && (
                    <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={back}
                    >
                        Go back
                    </Button>
                )}
                {!active && recovery.error && (
                    <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                            void refreshAccess();
                        }}
                    >
                        Refresh setup access
                    </Button>
                )}
            </div>
        </div>
    );
};

export const RestoreUploadStep = () => <RestoreStep source="upload" />;
export const RestoreProStep = () => <RestoreStep source="pro" />;
