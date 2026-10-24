"use client";

import { Button, buttonVariants } from "@repo/design-system/components/button";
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
import { ExternalLink } from "lucide-react";
import { type ReactNode, useRef } from "react";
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

function GroupLabel({ children }: { children: string | ReactNode }) {
    return (
        <p className="px-6 pt-4 pb-1 font-medium text-muted-foreground text-xs uppercase tracking-wide">
            {children}
        </p>
    );
}

export function WhatsNewDialog({
    open,
    onOpenChange,
    mode,
    sections,
    runningVersion,
    sinceVersion,
    latestVersion,
    dismissing = false,
}: WhatsNewDialogProps) {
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
                <DialogHeader className="gap-1 border-b px-6 pt-5 pr-12 pb-3 text-left">
                    <DialogTitle>What's new</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                {/* Plain min-h-0 flex-1 on the root never scrolled: the viewport has to flex too. */}
                <ScrollArea className="flex min-h-0 flex-1 flex-col [&>[data-slot=scroll-area-viewport]]:min-h-0 [&>[data-slot=scroll-area-viewport]]:flex-1">
                    {isEmpty && (
                        <p className="px-6 py-8 text-center text-muted-foreground text-sm">
                            No release notes found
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
                    <a
                        className={buttonVariants({ variant: "ghost" })}
                        href={RELEASES_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        All releases on GitHub
                        <ExternalLink />
                    </a>
                    <Button
                        disabled={dismissing}
                        onClick={() => onOpenChange(false)}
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
}
