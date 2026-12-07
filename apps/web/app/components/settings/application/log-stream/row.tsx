import { Badge } from "@repo/design-system/components/badge";
import {
    CodeBlock,
    CodeBlockActions,
    CodeBlockContent,
    CodeBlockCopyButton,
    CodeBlockDownloadButton,
} from "@repo/design-system/components/code-block";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { Timestamp } from "@repo/design-system/components/time";
import { font } from "@repo/design-system/fonts";
import { useHighlightedCode } from "@repo/design-system/hooks/use-highlighted-code";
import { cn } from "@repo/design-system/lib/utils";
import type { ApplicationLogEntry } from "@repo/observability/log-record";
import { AnimatePresence, m } from "motion/react";
import { type ReactElement, useMemo } from "react";

/** Shows a compact event summary with expandable, copyable structured details. */
export const LogEntryRow = ({
    entry,
}: {
    entry: ApplicationLogEntry;
}): ReactElement => {
    const code = JSON.stringify(entry, null, 2);
    const lines = useHighlightedCode(code, "json");
    const output = useMemo(() => JSON.stringify(entry, null, 4), [entry]);

    return (
        <m.li
            data-slot="log-entry"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="w-full bg-white dark:bg-slate-900"
            transition={{
                duration: 0.2,
                ease: "easeInOut",
            }}
        >
            <Collapsible className="group">
                <CollapsibleTrigger
                    className={cn(
                        "relative isolate grid min-h-(--row-h,3rem) w-full scroll-mt-6 grid-cols-(--cols) items-center gap-2 px-4 py-2 font-mono text-xs transition-colors hover:bg-accent/60 xl:gap-6",
                        font.GeistMono.className,
                    )}
                >
                    <span className="flex items-center gap-1 leading-none font-medium">
                        <Timestamp
                            value={entry.timestamp}
                            preset="dateTimeSeconds"
                            showZone={false}
                            className="text-kumo-subtle tabular-nums"
                        />
                    </span>

                    <span className="flex items-center gap-1 leading-none font-medium">
                        <LogEntryLevelBadge level={entry.level} />
                    </span>

                    <span className="hidden items-center gap-1 text-left leading-none font-normal lg:block">
                        {entry.details.operation}
                    </span>

                    <div className="flex min-w-0 flex-wrap items-baseline gap-4 truncate font-normal text-ellipsis">
                        <span className="flex-inline">
                            {typeof entry.details.context?.summary === "string"
                                ? entry.details.context.summary
                                : entry.message}
                        </span>

                        {entry.details.error && (
                            <span className="flex-inline truncate text-left text-kumo-danger opacity-50 transition-opacity group-hover:opacity-100 group-data-open:opacity-100">
                                {entry.details.error.name}:{" "}
                                {entry.details.error.message}
                            </span>
                        )}
                    </div>
                </CollapsibleTrigger>

                <AnimatePresence>
                    <CollapsibleContent className="p-1">
                        <m.div
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{
                                duration: 0.2,
                                ease: "easeInOut",
                            }}
                            className="origin-top"
                        >
                            <CodeBlock>
                                <CodeBlockActions>
                                    <CodeBlockDownloadButton value={output} />

                                    <CodeBlockCopyButton value={output} />
                                </CodeBlockActions>

                                <CodeBlockContent
                                    lineNumbers
                                    highlightedLines={lines}
                                >
                                    {code}
                                </CodeBlockContent>
                            </CodeBlock>
                        </m.div>
                    </CollapsibleContent>
                </AnimatePresence>
            </Collapsible>
        </m.li>
    );
};

/**
 * Maps severity to badge emphasis while keeping the level visible as text.
 *
 * @param props - The log level assigned to the entry.
 */
const LogEntryLevelBadge = ({
    level,
}: {
    level: ApplicationLogEntry["level"];
}): ReactElement => {
    const className = cn(
        "rounded-sm border text-[11px]! font-normal",
        font.inter.className,
    );

    if (level === "error")
        return (
            <Badge
                variant="destructive"
                className={cn(className, "border-red-200 dark:border-red-800")}
            >
                {level}
            </Badge>
        );

    if (level === "warn")
        return (
            <Badge
                className={cn(
                    className,
                    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300",
                )}
            >
                {level}
            </Badge>
        );

    if (level === "info")
        return (
            <Badge
                className={cn(
                    className,
                    "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300",
                )}
            >
                {level}
            </Badge>
        );

    if (level === "debug")
        return (
            <Badge variant="secondary" className={className}>
                {level}
            </Badge>
        );

    return (
        <Badge variant="outline" className={className}>
            {level}
        </Badge>
    );
};
