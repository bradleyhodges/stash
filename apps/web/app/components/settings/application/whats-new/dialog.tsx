"use client";

import { Button } from "@repo/design-system/components/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@repo/design-system/components/dialog";
import { ScrollArea } from "@repo/design-system/components/scroll-area";
import type { ReleaseNotesFile } from "@repo/shared/release-notes";
import { getBaseVersion, normalizeVersion } from "@repo/shared/release-version";
import { IconExternalLink, IconPackageOff } from "@tabler/icons-react";
import Link from "next/link";
import { type ReactElement, type ReactNode, useRef } from "react";
import type { WhatsNewSections } from "@/lib/releaseNotes";
import { ReleaseSection } from "./releases";

const RELEASES_URL = "https://github.com/bradleyhodges/stash/releases";

interface WhatsNewDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    mode: "auto" | "reopen";
    sections: WhatsNewSections;
    runningVersion: string;
    sinceVersion: string | null;
    latestVersion: string | null;
    dismissing?: boolean;
}

/**
 * Shows grouped release notes with copy appropriate to automatic and manual opening.
 *
 * @param props - The dialog state, release selection and installed and latest versions.
 */
export const WhatsNewDialog = ({
    open,
    onOpenChange,
    mode,
    sections,
    runningVersion,
    sinceVersion,
    latestVersion,
    dismissing = false,
}: WhatsNewDialogProps): ReactElement => {
    const contentRef = useRef<HTMLDivElement>(null);
    const version = `v${runningVersion}`;
    const description =
        mode === "reopen"
            ? `Release notes for Stash ${version}`
            : sinceVersion
              ? `Release notes for Stash ${version} installed since ${sinceVersion}`
              : `Stash was updated to version ${version}`;
    const runningBase = getBaseVersion(runningVersion);
    const latestBase =
        latestVersion === null
            ? null
            : getBaseVersion(normalizeVersion(latestVersion));
    const isEmpty =
        sections.lead.length +
            sections.patches.length +
            sections.earlier.length ===
        0;

    const section = (notes: ReleaseNotesFile, defaultOpen: boolean) => (
        <ReleaseSection
            key={notes.version}
            notes={notes}
            defaultOpen={defaultOpen}
            installed={notes.version === runningBase}
            latest={notes.version === latestBase}
        />
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                ref={contentRef}
                className="flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-2xl"
            >
                <DialogHeader className="gap-1 border-none px-6 pt-5 pr-12 pb-3 text-left">
                    <DialogTitle className="text-[18px] font-semibold">
                        What's new
                    </DialogTitle>

                    <DialogDescription className="text-base">
                        {description}
                    </DialogDescription>
                </DialogHeader>

                <ScrollArea className="flex min-h-0 flex-1 flex-col p-1 *:data-[slot=scroll-area-viewport]:min-h-0 *:data-[slot=scroll-area-viewport]:flex-1">
                    {isEmpty && (
                        <p className="flex flex-col items-center justify-center rounded-xl border border-gray-300/50 bg-accent/80 px-8 py-12 text-center text-sm text-muted-foreground">
                            <span className="flex flex-col items-center gap-2">
                                <IconPackageOff className="size-6" stroke={2} />

                                <span className="font-medium">
                                    No release notes
                                </span>
                            </span>
                        </p>
                    )}

                    {sections.lead.map((notes, index) =>
                        section(notes, index === 0),
                    )}

                    {sections.since && sections.patches.length > 0 && (
                        <>
                            <GroupLabel>
                                Since {sections.since ?? ""}
                            </GroupLabel>

                            {sections.patches.map((notes) =>
                                section(notes, false),
                            )}
                        </>
                    )}

                    {sections.earlier.length > 0 && (
                        <>
                            <GroupLabel>
                                Before {sections.since ?? ""}
                            </GroupLabel>

                            {sections.earlier.map((notes) =>
                                section(notes, false),
                            )}
                        </>
                    )}
                </ScrollArea>

                <DialogFooter className="border-t px-6 py-4 sm:justify-between">
                    <Link
                        href={RELEASES_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <Button variant="secondary" className="font-semibold!">
                            All releases on GitHub
                            <IconExternalLink className="size-4" stroke={2.5} />
                        </Button>
                    </Link>

                    <Button
                        disabled={dismissing}
                        onClick={() => onOpenChange(false)}
                        variant="primary"
                    >
                        {dismissing
                            ? "Saving…"
                            : mode === "auto"
                              ? "Got it"
                              : "Close"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

const GroupLabel = ({
    children,
}: {
    children: string | ReactNode;
}): ReactElement => (
    <p className="px-6 pt-4 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {children}
    </p>
);
