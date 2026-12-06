"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { ScrollArea } from "@repo/design-system/components/scroll-area";
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconAlertTriangle,
    IconPlayerPauseFilled,
    IconPlayerPlayFilled,
    IconRefresh,
} from "@tabler/icons-react";
import { m } from "motion/react";
import type { ReactElement, ReactNode } from "react";
import { LazyPresence } from "@/app/components/lazy-presence";
import styles from "../../../wealth/shared/workspace-motion.module.css";
import {
    ConfigSectionContent,
    ConfigSubsectionHeader,
} from "../config-section";
import { LogEntryRow } from "./row";
import { useApplicationLogs } from "./use-logs";

type ApplicationLogs = ReturnType<typeof useApplicationLogs>;

/** Display the live application log and the controls for its polling subscription. */
export const LogsPanel = (): ReactElement => {
    const logs = useApplicationLogs();
    const ready = logs.status === "empty" || logs.status === "ready";
    const hasEntries = logs.entries.length > 0;

    return (
        <div
            className={cn("mt-0! space-y-4 p-0!", styles.section)}
            data-slot="panel"
        >
            <ConfigSubsectionHeader title="Application logs" />

            <ConfigSectionContent>
                <LogToolbar logs={logs} />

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

                {!hasEntries && ready && (
                    <p className="py-6 text-sm text-kumo-subtle">
                        No server events have been recorded yet.
                    </p>
                )}

                <LogEntries
                    entries={logs.entries}
                    generation={logs.generation}
                    waiting={hasEntries && ready && !logs.paused}
                />
            </ConfigSectionContent>
        </div>
    );
};

/** Keep the available stream controls in sync with the connection status. */
const LogToolbar = ({ logs }: { logs: ApplicationLogs }): ReactElement => {
    const canRetry =
        logs.status === "reconnecting" || logs.status === "unavailable";

    return (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <div role="status" className="text-xs text-kumo-subtle">
                <LogStreamStatus
                    paused={logs.paused}
                    status={logs.status}
                    message={logs.message}
                />
            </div>

            <div className="flex gap-2">
                {canRetry && (
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={logs.retry}
                    >
                        <IconRefresh stroke={2} className="size-4" />
                        Refresh
                    </Button>
                )}

                {logs.status !== "denied" && (
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => logs.setPaused(!logs.paused)}
                        disabled={canRetry}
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
    );
};

/** Announce the stream state, giving an explicit pause precedence over polling status. */
const LogStreamStatus = ({
    paused,
    status,
    message,
}: Pick<ApplicationLogs, "paused" | "status" | "message">): ReactNode => {
    if (paused) return "Updates paused";

    switch (status) {
        case "reconnecting":
            return (
                <div className="flex flex-row items-center gap-2 rounded-full border border-kumo-line px-2 py-1 text-xs leading-none">
                    <div className="relative h-1 w-6 overflow-hidden rounded-full bg-gray-100 shadow-inner dark:bg-gray-800">
                        <div
                            className="animate-stretch-bounce absolute h-full rounded-full bg-primary"
                            style={{ width: "20px" }}
                        />
                    </div>

                    <span>Connection lost. Reconnecting.</span>
                </div>
            );
        case "loading":
            return (
                <div className="flex flex-row items-center gap-2">
                    <Spinner className="size-4" />

                    <span>Loading logs.</span>
                </div>
            );
        case "empty":
        case "ready":
            return (
                <div className="flex flex-row items-center gap-2">
                    <span className="relative flex size-2">
                        <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-600 opacity-75" />

                        <span className="relative inline-flex size-full rounded-full bg-green-500" />
                    </span>

                    <span>Streaming logs live</span>
                </div>
            );
        case "unavailable":
            return (
                <div className="flex flex-row items-center gap-2">
                    <IconAlertTriangle
                        stroke={2}
                        className="size-4 text-amber-600"
                    />

                    <span>Log storage unavailable</span>
                </div>
            );
        case "denied":
            return message;
    }
};

/** Show newest entries first and discard their animations when the log generation changes. */
const LogEntries = ({
    entries,
    generation,
    waiting,
}: Pick<ApplicationLogs, "entries" | "generation"> & {
    waiting: boolean;
}): ReactElement => (
    <ScrollArea hidden={entries.length === 0}>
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

                <span className="hidden lg:block">Operation</span>

                <span>Message</span>
            </div>

            <ol
                aria-label="Application log entries"
                className="m-0! w-full divide-y divide-kumo-line rounded-lg border-t border-kumo-line bg-accent text-sm"
            >
                <LazyPresence key={generation}>
                    {waiting && (
                        <m.li
                            key="waiting-for-entries"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{
                                duration: 0.2,
                                ease: "easeInOut",
                            }}
                            className="flex min-h-10 flex-row items-center justify-center gap-2 space-y-1 bg-accent/10 px-4 py-3 text-xs"
                        >
                            <Spinner className="size-4 text-gray-400" />

                            <span className="leading-none text-gray-600">
                                Waiting for new log entries…
                            </span>
                        </m.li>
                    )}

                    {[...entries].reverse().map((entry) => (
                        <LogEntryRow key={entry.id} entry={entry} />
                    ))}
                </LazyPresence>
            </ol>
        </div>
    </ScrollArea>
);
