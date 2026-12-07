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
import { IconChevronRight, IconExternalLink } from "@tabler/icons-react";
import Link from "next/link";
import { type ReactElement, type ReactNode, useState } from "react";

const ISSUES_URL = "https://github.com/bradleyhodges/stash/issues";

const CHIP_CLASSES: Record<ReleaseChangeType, string> = {
    new: "bg-success/15 text-success",
    improved: "bg-primary/15 text-primary",
    fix: "bg-warning/15 text-warning",
    security: "bg-destructive/15 text-destructive",
    note: "bg-secondary text-secondary-foreground",
};

// Two no-break spaces glue a link to the last word, so a link never wraps onto a line by itself
const LINK_GAP = "  ";

interface ReleaseSectionProps {
    notes: ReleaseNotesFile;
    defaultOpen: boolean;
    installed: boolean;
    latest: boolean;
}

/**
 * Displays a collapsible release and orders its changes by the release catalogue's type
 * order.
 *
 * @param props - The release, its initial expansion state and the version badges to show.
 */
export const ReleaseSection = ({
    notes,
    defaultOpen,
    installed,
    latest,
}: ReleaseSectionProps): ReactElement => {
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
                <IconChevronRight
                    aria-hidden="true"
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

                <span className="text-xs text-muted-foreground">
                    {count}

                    <span className="sm:hidden"> · {date}</span>
                </span>

                <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
                    {date}
                </span>
            </CollapsibleTrigger>

            <CollapsibleContent className="space-y-4 px-6 pb-5">
                {notes.headline && (
                    <div className="py-4 text-center">
                        <p className="text-xs font-medium tracking-wide text-primary uppercase">
                            {`${parsed.major}.${parsed.minor}`}
                        </p>

                        <p className="mt-1.5 text-lg font-semibold text-balance">
                            {notes.headline}
                        </p>
                    </div>
                )}

                {notes.highlights && (
                    <div className="grid gap-3 sm:grid-cols-2">
                        {releaseEntries(notes.highlights).map(
                            ({ item: highlight, key }) => (
                                <div
                                    key={key}
                                    className="bg-card-raised rounded-lg border p-4"
                                >
                                    <h3 className="text-sm font-medium">
                                        {highlight.title}
                                    </h3>

                                    <p className="mt-1 max-w-prose text-sm leading-relaxed wrap-anywhere text-muted-foreground">
                                        {withInlineCode(highlight.body)}
                                    </p>

                                    {highlight.docs && (
                                        <a
                                            href={highlight.docs}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                        >
                                            {releaseLinkLabel(
                                                highlight.docs,
                                            ) === "GitHub"
                                                ? "Source"
                                                : "Docs"}

                                            <IconExternalLink
                                                aria-hidden="true"
                                                className="size-3"
                                            />
                                        </a>
                                    )}
                                </div>
                            ),
                        )}
                    </div>
                )}

                <ul className="space-y-2">
                    {releaseEntries(changes).map(({ item: change, key }) => (
                        <li
                            key={key}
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

                            <p className="inline min-w-0 text-sm leading-6 wrap-anywhere sm:block sm:leading-5">
                                {withInlineCode(change.text)}

                                {releaseEntries(change.refs ?? []).map(
                                    ({ item: ref, key }) => (
                                        <span key={key}>
                                            {LINK_GAP}

                                            <a
                                                href={`${ISSUES_URL}/${ref.slice(1)}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-xs text-muted-foreground hover:text-foreground"
                                            >
                                                {ref}
                                            </a>
                                        </span>
                                    ),
                                )}

                                {change.docs && (
                                    <span>
                                        {LINK_GAP}

                                        <Link
                                            href={change.docs}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-0.5 text-xs whitespace-nowrap text-primary hover:underline"
                                        >
                                            {releaseLinkLabel(change.docs) ===
                                            "GitHub"
                                                ? "Source"
                                                : "Docs"}

                                            <IconExternalLink
                                                aria-hidden="true"
                                                className="size-3"
                                            />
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
};

/** Versioned notes can repeat content. Number equal entries without tying identities to position. */
const releaseEntries = <T,>(
    items: readonly T[],
): { item: T; key: string }[] => {
    const occurrences = new Map<string, number>();
    return items.map((item) => {
        const content = JSON.stringify(item);
        const occurrence = (occurrences.get(content) ?? 0) + 1;
        occurrences.set(content, occurrence);

        return { item, key: `${content}:${occurrence}` };
    });
};

/**
 * Renders backtick-delimited release text as inline code while preserving the surrounding copy.
 *
 * @param text - The release note text to display.
 *
 * @returns The sequence of plain text and code nodes.
 */
const withInlineCode = (text: string): ReactNode[] => {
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
};
