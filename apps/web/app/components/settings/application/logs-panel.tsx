"use client";

import { Badge } from "@repo/design-system/components/badge";
import {
    CodeBlock,
    CodeBlockActions,
    CodeBlockContent,
    CodeBlockCopyButton,
    CodeBlockDownloadButton,
    CodeBlockLine,
} from "@repo/design-system/components/code-block";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { ScrollArea } from "@repo/design-system/components/scroll-area";
import { Spinner } from "@repo/design-system/components/spinner";
import { Timestamp } from "@repo/design-system/components/time";
import { font } from "@repo/design-system/fonts";
import { useHighlightedCode } from "@repo/design-system/hooks/use-highlighted-code";
import { cn } from "@repo/design-system/lib/utils";
import type { ApplicationLogEntry } from "@repo/observability/log-record";
import {
    IconAlertTriangle,
    IconPlayerPauseFilled,
    IconPlayerPlayFilled,
    IconRefresh,
} from "@tabler/icons-react";
import { AnimatePresence, m } from "framer-motion";
import { useMemo } from "react";

import { LazyPresence } from "@/app/components/lazy-presence";

import styles from "../../wealth/shared/workspace-motion.module.css";
import { ConfigSectionContent, ConfigSubsectionHeader } from "./config-section";
import { useApplicationLogs } from "./use-application-logs";

export function LogsPanel() {
    const logs = useApplicationLogs();

    const logsReady = useMemo(
        () => logs.status === "empty" || logs.status === "ready",
        [logs.status],
    );

    return (
        <div
            className={cn("mt-0! space-y-4 p-0!", styles.section)}
            data-slot="panel"
        >
            <ConfigSubsectionHeader title="Application logs" />

            <ConfigSectionContent>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                    <div role="status" className="text-xs text-kumo-subtle">
                        {logs.paused ? (
                            "Updates paused"
                        ) : logs.status === "reconnecting" ? (
                            <div className="flex flex-row items-center gap-2 rounded-full border border-kumo-line px-2 py-1 text-xs leading-none">
                                <div className="relative h-1 w-6 overflow-hidden rounded-full bg-gray-100 shadow-inner dark:bg-gray-800">
                                    <div
                                        className="animate-stretch-bounce absolute h-full rounded-full bg-primary"
                                        style={{ width: "20px" }}
                                    />
                                </div>
                                <span>Connection lost. Reconnecting…</span>
                            </div>
                        ) : logs.status === "loading" ? (
                            <div className="flex flex-row items-center gap-2">
                                <Spinner className="size-4" />
                                <span>Loading logs…</span>
                            </div>
                        ) : logsReady ? (
                            <div className="flex flex-row items-center gap-2">
                                <span className="relative flex size-2">
                                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-600 opacity-75"></span>
                                    <span className="relative inline-flex size-full rounded-full bg-green-500"></span>
                                </span>

                                <span>Streaming logs live</span>
                            </div>
                        ) : logs.status === "unavailable" ? (
                            <div className="flex flex-row items-center gap-2">
                                <IconAlertTriangle
                                    stroke={2}
                                    className="size-4 text-amber-600"
                                />
                                <span>Log storage unavailable</span>
                            </div>
                        ) : (
                            logs.message
                        )}
                    </div>

                    <div className="flex gap-2">
                        {logs.status === "reconnecting" ||
                        logs.status === "unavailable" ? (
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={logs.retry}
                            >
                                <IconRefresh stroke={2} className="size-4" />
                                Refresh
                            </Button>
                        ) : null}

                        {logs.status !== "denied" && (
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => logs.setPaused(!logs.paused)}
                                disabled={
                                    logs.status === "reconnecting" ||
                                    logs.status === "unavailable"
                                }
                            >
                                {logs.paused ? (
                                    <>
                                        <IconPlayerPlayFilled className="size-4" />
                                        Follow live
                                    </>
                                ) : (
                                    <>
                                        <IconPlayerPauseFilled className="size-4" />
                                        Pause updates
                                    </>
                                )}
                            </Button>
                        )}
                    </div>
                </div>

                {logs.status === "unavailable" && (
                    <p className="text-sm">
                        The server cannot read its log file. Check that file
                        logging is enabled and its mounted log folder is
                        writable.
                    </p>
                )}

                {logs.rotated && (
                    <p className="text-sm text-kumo-subtle">
                        Older entries have expired. Showing the current log.
                    </p>
                )}

                {!logs.entries.length && logsReady && (
                    <p className="py-6 text-sm text-kumo-subtle">
                        No server events have been recorded yet.
                    </p>
                )}

                {logs.entries.length > 0 && (
                    <ScrollArea>
                        <div
                            data-slot="table"
                            className="m-0! w-full rounded-lg border border-kumo-line bg-kumo-tint/50 text-sm [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]"
                            style={
                                {
                                    "--cols-wide":
                                        "minmax(220px,1.8fr) 100px minmax(80px,120px) minmax(260px,100%)",
                                    "--row-h": "3rem",
                                    "--cols-narrow": "minmax(0,1fr) auto",
                                } as React.CSSProperties
                            }
                        >
                            <div
                                data-slot="header"
                                className="m-px grid w-full grid-cols-(--cols) items-center gap-2 px-4 py-2.5 text-sm font-semibold text-kumo-subtle xl:gap-6"
                            >
                                <span>Timestamp</span>
                                <span>Level</span>
                                <span className="hidden lg:block">
                                    Operation
                                </span>
                                <span>Message</span>
                            </div>

                            <ol
                                aria-label="Application log entries"
                                className="m-0! w-full divide-y divide-kumo-line rounded-lg border-t border-kumo-line bg-accent text-sm"
                            >
                                <LazyPresence>
                                    {logsReady && !logs.paused && (
                                        <m.li
                                            key="waiting-for-entries"
                                            initial={{ opacity: 0, height: 0 }}
                                            animate={{
                                                opacity: 1,
                                                height: "2.5rem",
                                            }}
                                            exit={{ opacity: 0, height: 0 }}
                                            transition={{
                                                duration: 0.2,
                                                ease: "easeInOut",
                                            }}
                                            className="flex flex-row items-center justify-center gap-2 space-y-1 bg-accent/10 px-4 py-3 text-xs"
                                        >
                                            <Spinner className="size-4 text-gray-400" />
                                            <span className="leading-none text-gray-600">
                                                Waiting for new log entries…
                                            </span>
                                        </m.li>
                                    )}

                                    {[...logs.entries]
                                        .reverse()
                                        .map((entry) => (
                                            <LogEntryRow
                                                key={entry.id}
                                                entry={entry}
                                            />
                                        ))}
                                </LazyPresence>
                            </ol>
                        </div>
                    </ScrollArea>
                )}
            </ConfigSectionContent>
        </div>
    );
}

function LogEntryRow({ entry }: { entry: ApplicationLogEntry }) {
    const lines = useHighlightedCode(JSON.stringify(entry, null, 2), "json");
    const output = useMemo(() => JSON.stringify(entry, null, 4), [entry]);

    return (
        <m.li
            data-slot="log-entry"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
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
                            initial={{ opacity: 0, scale: 0.95, height: 0 }}
                            animate={{ opacity: 1, scale: 1, height: "auto" }}
                            exit={{ opacity: 0, scale: 0.95, height: 0 }}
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

                                <CodeBlockContent lineNumbers>
                                    {lines.map((line, index) => (
                                        <CodeBlockLine
                                            key={
                                                // biome-ignore lint/suspicious/noArrayIndexKey: The index is the line number, so this is a safe and reliable key
                                                index
                                            }
                                        >
                                            {line}
                                        </CodeBlockLine>
                                    ))}
                                </CodeBlockContent>
                            </CodeBlock>
                        </m.div>
                    </CollapsibleContent>
                </AnimatePresence>
            </Collapsible>
        </m.li>
    );
}

function LogEntryLevelBadge({
    level,
}: {
    level: ApplicationLogEntry["level"];
}) {
    const className = cn(
        "rounded-sm border text-[11px]! font-normal",
        font.inter.className,
    );

    if (level === "error") {
        return (
            <Badge
                variant="destructive"
                className={cn(className, "border-red-200 dark:border-red-800")}
            >
                {level}
            </Badge>
        );
    }

    if (level === "warn") {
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
    }

    if (level === "info") {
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
    }

    if (level === "debug") {
        return (
            <Badge variant="secondary" className={className}>
                {level}
            </Badge>
        );
    }

    return (
        <Badge variant="outline" className={className}>
            {level}
        </Badge>
    );
}
