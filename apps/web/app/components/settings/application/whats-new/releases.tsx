"use client";

import dayjs from "@repo/dayjs";
import { Badge } from "@repo/design-system/components/badge";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { cn } from "@repo/design-system/lib/utils";
import {
    RELEASE_CHANGE_TYPES,
    type ReleaseChangeType,
    type ReleaseNotesFile,
    releaseLinkLabel,
} from "@repo/shared/release-notes";
import { parseVersion } from "@repo/shared/release-version";
import { ChevronRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

const ISSUES_URL = "https://github.com/bradleyhodges/stash/issues";

const CHIP_CLASSES: Record<ReleaseChangeType, string> = {
    new: "bg-success/15 text-success",
    improved: "bg-primary/15 text-primary",
    fix: "bg-warning/15 text-warning",
    security: "bg-destructive/15 text-destructive",
    note: "bg-secondary text-secondary-foreground",
};

// Two no-break spaces glue a link to the last word, so a link never wraps onto a line by itself.
const LINK_GAP = "  ";

function withInlineCode(text: string): ReactNode[] {
    const parts: ReactNode[] = [];
    let cursor = 0;
    for (const match of text.matchAll(/`([^`]+)`/g)) {
        parts.push(text.slice(cursor, match.index));
        parts.push(
            <code
                key={match.index}
                className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"
            >
                {match[1]}
            </code>,
        );
        cursor = match.index + match[0].length;
    }
    parts.push(text.slice(cursor));
    return parts;
}

interface ReleaseSectionProps {
    notes: ReleaseNotesFile;
    defaultOpen: boolean;
    installed: boolean;
    latest: boolean;
}

export function ReleaseSection({
    notes,
    defaultOpen,
    installed,
    latest,
}: ReleaseSectionProps) {
    const [open, setOpen] = useState(defaultOpen);
    const parsed = parseVersion(notes.version);
    const date = dayjs(notes.date).format("D MMM YYYY");
    const changes = [...notes.changes].sort(
        (a, b) =>
            RELEASE_CHANGE_TYPES.indexOf(a.type) -
            RELEASE_CHANGE_TYPES.indexOf(b.type),
    );
    const count = `${changes.length} changes`;

    return (
        <Collapsible
            open={open}
            onOpenChange={setOpen}
            className="border-b last:border-b-0"
        >
            <CollapsibleTrigger className="flex w-full cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-6 py-3 text-left hover:bg-muted/40">
                <ChevronRight
                    className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform",
                        open && "rotate-90",
                    )}
                />
                <span className="font-semibold tabular-nums">
                    v{notes.version}
                </span>
                {installed && <Badge variant="secondary">Installed</Badge>}
                {latest && <Badge>Latest</Badge>}
                <span className="text-muted-foreground text-xs">
                    {count}
                    <span className="sm:hidden"> · {date}</span>
                </span>
                <span className="ml-auto hidden text-muted-foreground text-xs sm:inline">
                    {date}
                </span>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4 px-6 pb-5">
                {notes.headline && (
                    <div className="py-4 text-center">
                        <p className="font-medium text-primary text-xs uppercase tracking-wide">
                            {`${parsed.major}.${parsed.minor}`}
                        </p>
                        <p className="mt-1.5 text-balance font-semibold text-lg">
                            {notes.headline}
                        </p>
                    </div>
                )}
                {notes.highlights && (
                    <div className="grid gap-3 sm:grid-cols-2">
                        {notes.highlights.map((highlight) => (
                            <div
                                key={highlight.title}
                                className="rounded-lg border bg-card-raised p-4"
                            >
                                <h3 className="font-medium text-sm">
                                    {highlight.title}
                                </h3>
                                <p className="mt-1 max-w-prose text-muted-foreground text-sm leading-relaxed [overflow-wrap:anywhere]">
                                    {withInlineCode(highlight.body)}
                                </p>
                                {highlight.docs && (
                                    <a
                                        href={highlight.docs}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="mt-2 inline-flex items-center gap-1 text-primary text-xs hover:underline"
                                    >
                                        {releaseLinkLabel(highlight.docs) ===
                                        "GitHub"
                                            ? "Source"
                                            : "Docs"}
                                        <ExternalLink className="size-3" />
                                    </a>
                                )}
                            </div>
                        ))}
                    </div>
                )}
                <ul className="space-y-2">
                    {changes.map((change) => (
                        <li
                            key={change.text}
                            className="sm:grid sm:grid-cols-[4.5rem_1fr] sm:items-start sm:gap-x-3"
                        >
                            <Badge
                                className={cn(
                                    "mr-2 sm:mt-px sm:mr-0 sm:justify-self-start",
                                    CHIP_CLASSES[change.type],
                                )}
                            >
                                {change.type}
                            </Badge>
                            <p className="inline min-w-0 text-sm leading-6 [overflow-wrap:anywhere] sm:block sm:leading-5">
                                {withInlineCode(change.text)}
                                {change.refs?.map((ref) => (
                                    <span key={ref}>
                                        {LINK_GAP}
                                        <a
                                            href={`${ISSUES_URL}/${ref.slice(1)}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-muted-foreground text-xs hover:text-foreground"
                                        >
                                            {ref}
                                        </a>
                                    </span>
                                ))}
                                {change.docs && (
                                    <span>
                                        {LINK_GAP}
                                        <Link
                                            href={change.docs}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-0.5 whitespace-nowrap text-primary text-xs hover:underline"
                                        >
                                            {releaseLinkLabel(change.docs) ===
                                            "GitHub"
                                                ? "Source"
                                                : "Docs"}
                                            <ExternalLink className="size-3" />
                                        </Link>
                                    </span>
                                )}
                            </p>
                        </li>
                    ))}
                </ul>
            </CollapsibleContent>
        </Collapsible>
    );
}
