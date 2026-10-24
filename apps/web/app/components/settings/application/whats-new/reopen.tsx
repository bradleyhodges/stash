"use client";

import { Button } from "@repo/design-system/components/button";
import { useState } from "react";
import { useWhatsNew } from "@/app/hooks/queries/useWhatsNew";
import { RELEASE_NOTES, selectReopen } from "@/lib/releaseNotes";
import { WhatsNewDialog } from "./dialog";

/** Reopening release notes does not change the account's dismissal state. */
export function WhatsNewReopen() {
    const [open, setOpen] = useState(false);
    const { data, error, isPending, refetch } = useWhatsNew();
    if (error)
        return (
            <Button variant="outline" onClick={() => void refetch()}>
                Retry loading release notes
            </Button>
        );
    return (
        <>
            <Button
                variant="outline"
                disabled={isPending || !data}
                onClick={() => setOpen(true)}
            >
                What’s new
            </Button>
            {data && (
                <WhatsNewDialog
                    open={open}
                    onOpenChange={setOpen}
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
