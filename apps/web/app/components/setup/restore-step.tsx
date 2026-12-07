"use client";

import { Button } from "@repo/design-system/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import {
    isSecureRecoveryOrigin,
    type RecoveryStatus,
    recoveryFinished,
    recoveryTransportMessage,
} from "@repo/setup/recovery";
import Link from "next/link";
import type { JSX } from "react";
import { useSetupStore } from "@/app/state/setup";
import { recoveryFailureMessage } from "@/lib/setup/recovery-client";
import { useRecovery } from "@/lib/setup/use-recovery";
import { useSetup } from "./context";
import { SetupHeading, SetupSubHeading } from "./heading";
import { RestoreFields, useRestoreDraft } from "./restore-fields";

const PHASE_TEXT: Record<RecoveryStatus["phase"], string> = {
    awaiting_upload: "Choose your backup to finish uploading it.",
    receiving: "Uploading your backup.",
    downloading: "Downloading your current Stash Pro backup.",
    validating: "Checking the backup and recovery key.",
    restoring: "Restoring your accounts and files.",
    cancelling: "Cancelling recovery safely.",
    completed: "Your backup has been restored.",
    failed: "The backup could not be restored.",
    cancelled: "Recovery was cancelled.",
};

/** Offer recovery only when the instance advertises it, starting fresh if availability changes. */
export const RestoreStep = ({ source }: RestoreStepProps): JSX.Element => {
    const setup = useSetup();
    if (!setup.status.recoveryAvailable)
        return (
            <div className="flex flex-col gap-4 px-8 py-6 pb-10">
                <div className="flex flex-col px-4 pt-3 pb-6">
                    <SetupHeading>Restore a backup</SetupHeading>

                    <SetupSubHeading>
                        Backup restoration is not available on this instance
                        yet. Your instance has not been changed.
                    </SetupSubHeading>
                </div>

                <Button type="button" variant="secondary" onClick={goBack}>
                    Go back
                </Button>
            </div>
        );

    return <AvailableRestoreStep source={source} />;
};

type RestoreStepProps = { source: RecoveryStatus["source"] };
type Recovery = ReturnType<typeof useRecovery>;

/** Return to the setup method chooser, which manages its own navigation controls. */
const goBack = (): void =>
    useSetupStore.setState({
        currentStep: 1,
        transitionDirection: "back",
        hideFooter: true,
        hideStepper: true,
    });

/** Show service-confirmed progress and distinguish the initial request from a pending upload. */
const RestoreProgress = ({
    recovery,
    spinning,
}: {
    recovery: Recovery;
    spinning: boolean;
}) => {
    const { operation, checking, working } = recovery;
    if (!operation && !checking && !working) return null;

    let message = operation
        ? PHASE_TEXT[operation.phase]
        : "Starting recovery.";
    if (checking) message = "Checking recovery progress.";
    else if (working && operation?.phase === "awaiting_upload")
        message = "Uploading your backup.";

    return (
        <div role="status" className="flex flex-col gap-2 px-4 text-sm">
            <span className="flex items-center gap-2">
                {spinning && <Spinner className="size-4" />}

                {message}
            </span>

            {operation?.totalBytes !== undefined &&
                operation.bytesReceived !== undefined &&
                (operation.phase === "receiving" ||
                    operation.phase === "downloading") && (
                    <progress
                        aria-label="Backup transfer progress"
                        value={operation.bytesReceived}
                        max={operation.totalBytes}
                        className="h-2 w-full"
                    />
                )}
        </div>
    );
};

/** Expose only actions compatible with the service phase and the pending form task. */
const RestoreActions = ({
    recovery,
    draft,
    active,
    canStart,
}: {
    recovery: Recovery;
    draft: ReturnType<typeof useRestoreDraft>;
    active: boolean;
    canStart: boolean;
}) => (
    <div className="flex flex-wrap gap-2 px-4">
        {canStart && (
            <Button
                type="button"
                variant="primary"
                disabled={
                    draft.busy ||
                    recovery.uncertain ||
                    recovery.operation?.errorCode === "recovery_required"
                }
                onClick={draft.start}
            >
                {draft.fields.awaitingUpload
                    ? "Upload backup"
                    : "Restore backup"}
            </Button>
        )}

        {active && (
            <Button
                type="button"
                variant="secondary"
                disabled={recovery.operation?.phase === "cancelling"}
                onClick={recovery.cancel}
            >
                Cancel recovery
            </Button>
        )}

        <Button
            type="button"
            variant="secondary"
            disabled={recovery.checking}
            onClick={recovery.refresh}
        >
            Check progress
        </Button>

        {!active && (
            <Button
                type="button"
                variant="ghost"
                disabled={draft.busy}
                onClick={goBack}
            >
                Go back
            </Button>
        )}

        {!active && recovery.error && (
            <Button
                type="button"
                variant="ghost"
                disabled={draft.busy}
                onClick={draft.refreshAccess}
            >
                Refresh setup access
            </Button>
        )}
    </div>
);

/** Render an available recovery and retain the draft DOM while checking the operation. */
const AvailableRestoreStep = ({ source }: RestoreStepProps) => {
    const recovery = useRecovery();
    const draft = useRestoreDraft(source, recovery);
    const { operation } = recovery;
    const active = !!operation && !recoveryFinished(operation);
    const needsSubmission = !active || draft.fields.awaitingUpload;
    const canStart = needsSubmission && isSecureRecoveryOrigin(location.origin);
    const error =
        needsSubmission && !canStart
            ? recoveryTransportMessage
            : draft.error ||
              recovery.error ||
              (operation?.phase === "failed"
                  ? recoveryFailureMessage(operation.errorCode)
                  : "");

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

            {canStart && (
                <div hidden={recovery.checking}>
                    <RestoreFields {...draft.fields} />
                </div>
            )}

            <RestoreProgress
                recovery={recovery}
                spinning={active || draft.busy}
            />

            {error && (
                <p role="alert" className="px-4 text-sm text-red-700">
                    {error}
                </p>
            )}

            <RestoreActions
                recovery={recovery}
                draft={draft}
                active={active}
                canStart={canStart}
            />
        </div>
    );
};

export const RestoreUploadStep = (): JSX.Element => (
    <RestoreStep source="upload" />
);

export const RestoreProStep = (): JSX.Element => <RestoreStep source="pro" />;
