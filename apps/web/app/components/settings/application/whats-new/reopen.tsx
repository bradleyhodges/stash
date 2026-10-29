"use client";

import {
    Button,
    type ButtonProps,
} from "@repo/design-system/components/button";
import { useState } from "react";

import { useWhatsNew } from "@/app/hooks/queries/useWhatsNew";
import { RELEASE_NOTES, selectReopen } from "@/lib/releaseNotes";

import { WhatsNewDialog } from "./dialog";

export function WhatsNewReopen({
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
      }) {
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
    const dialogOpen = open ?? uncontrolledOpen;
    const { data, error, isPending, refetch } = useWhatsNew();

    const setDialogOpen = (next: boolean) => {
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
}
