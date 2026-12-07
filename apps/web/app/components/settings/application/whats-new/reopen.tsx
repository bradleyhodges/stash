"use client";

import {
    Button,
    type ButtonProps,
} from "@repo/design-system/components/button";
import { type ReactElement, useState } from "react";
import { useWhatsNew } from "@/app/hooks/queries/use-whats-new";
import { RELEASE_NOTES, selectReopen } from "@/lib/releaseNotes";
import { WhatsNewDialog } from "./dialog";

/**
 * Opens release notes from an explicit action, supporting both controlled and local dialog
 * state.
 *
 * @param props - The trigger and optional controlled dialog state.
 */
export const WhatsNewReopen = ({
    children,
    open,
    onOpenChange,
    ...props
}:
    | (ButtonProps & { open?: never; onOpenChange?: never })
    | {
          children?: React.ReactNode;
          open?: boolean;
          onOpenChange?: (open: boolean) => void;
      }): ReactElement => {
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
    const dialogOpen = open ?? uncontrolledOpen;
    const { data, error, isPending, refetch } = useWhatsNew();

    /**
     * Keeps local dialog state in sync when the parent does not control it.
     *
     * @param next - Whether the release notes dialog is open.
     */
    const setDialogOpen = (next: boolean): void => {
        if (open === undefined) setUncontrolledOpen(next);
        onOpenChange?.(next);
    };

    if (error)
        return (
            <Button variant="outline" onClick={() => void refetch()}>
                Retry loading release notes
            </Button>
        );

    return (
        <>
            {children ? (
                children
            ) : (
                <Button
                    variant="outline"
                    disabled={isPending || !data}
                    onClick={() => setDialogOpen(true)}
                    {...props}
                >
                    What's new
                </Button>
            )}

            {data && (
                <WhatsNewDialog
                    open={dialogOpen}
                    onOpenChange={setDialogOpen}
                    mode="reopen"
                    sections={selectReopen(RELEASE_NOTES, data.runningVersion)}
                    runningVersion={data.runningVersion}
                    sinceVersion={null}
                    latestVersion={null}
                />
            )}
        </>
    );
};
