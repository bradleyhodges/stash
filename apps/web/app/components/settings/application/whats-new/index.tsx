"use client";

import { WHATS_NEW_LEGACY } from "@repo/shared/release-notes";
import { isPrerelease } from "@repo/shared/release-version";
import { type ReactElement, useMemo, useState } from "react";
import { toast } from "sonner";
import {
    useDismissWhatsNew,
    useWhatsNew,
} from "@/app/hooks/queries/use-whats-new";
import { RELEASE_NOTES, selectAutoOpen } from "@/lib/releaseNotes";
import { WhatsNewDialog } from "./dialog";

/**
 * Automatically opens the notes when the current release needs acknowledgement from this
 * user.
 */
export const WhatsNewAutoOpen = (): ReactElement | null => {
    const { data: state } = useWhatsNew();
    const dismiss = useDismissWhatsNew();
    const [closed, setClosed] = useState(false);

    const sections = useMemo(
        () =>
            state
                ? selectAutoOpen(
                      RELEASE_NOTES,
                      state.runningVersion,
                      state.lastSeenVersion,
                  )
                : null,
        [state],
    );

    if (!state || !sections || closed) return null;

    const since =
        !isPrerelease(state.runningVersion) &&
        state.lastSeenVersion &&
        state.lastSeenVersion !== WHATS_NEW_LEGACY
            ? state.lastSeenVersion
            : null;

    return (
        <WhatsNewDialog
            open
            onOpenChange={(open) => {
                if (open || dismiss.isPending) return;
                dismiss.mutate(undefined, {
                    onSuccess: () => setClosed(true),
                    onError: (error) => toast.error(error.message),
                });
            }}
            mode="auto"
            sections={sections}
            runningVersion={state.runningVersion}
            sinceVersion={since}
            latestVersion={null}
            dismissing={dismiss.isPending}
        />
    );
};
