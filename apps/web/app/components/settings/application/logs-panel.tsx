"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../wealth/shared/section";
import { SectionHeading } from "../shared/section-heading";
import { useApplicationLogs } from "./use-application-logs";

const levels = {
    error: "Error",
    warn: "Warning",
    info: "Info",
    debug: "Debug",
} as const;

const timestampFormat = new Intl.DateTimeFormat(undefined, {
    dateStyle: "short",
    timeStyle: "medium",
});

export function LogsPanel() {
    const logs = useApplicationLogs();
    return (
        <Section>
            <SectionHeader>
                <SectionHeading
                    label="Application logs"
                    explanation="Server events from the application log file. New entries appear automatically while this tab is open."
                >
                    Application logs
                </SectionHeading>
            </SectionHeader>
            <SectionContent>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p role="status" className="text-kumo-subtle text-sm">
                        {logs.paused
                            ? "Updates paused"
                            : logs.status === "loading"
                              ? "Loading logs…"
                              : logs.status === "ready" ||
                                  logs.status === "empty"
                                ? "Following new entries"
                                : logs.status === "unavailable"
                                  ? "Log storage unavailable"
                                  : logs.message}
                    </p>
                    <div className="flex gap-2">
                        {logs.status === "reconnecting" ||
                        logs.status === "unavailable" ? (
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={logs.retry}
                            >
                                Try again
                            </Button>
                        ) : null}
                        {logs.status !== "denied" && (
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => logs.setPaused(!logs.paused)}
                            >
                                {logs.paused
                                    ? "Resume updates"
                                    : "Pause updates"}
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
                    <p className="text-kumo-subtle text-sm">
                        Older entries have expired. Showing the current log.
                    </p>
                )}
                {!logs.entries.length &&
                    (logs.status === "empty" || logs.status === "ready") && (
                        <p className="py-6 text-kumo-subtle text-sm">
                            No server events have been recorded yet.
                        </p>
                    )}
                {logs.entries.length > 0 && (
                    <>
                        <p className="text-kumo-subtle text-sm tabular-nums">
                            Showing the latest {logs.entries.length} entries, up
                            to 500. Newest first.
                        </p>
                        <ol
                            aria-label="Application log entries"
                            className="max-h-[36rem] divide-y divide-kumo-line overflow-y-auto rounded-lg border border-kumo-line px-4"
                        >
                            {[...logs.entries].reverse().map((entry) => (
                                <li
                                    key={entry.id}
                                    className="space-y-1 py-3 text-sm"
                                >
                                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                                        <span className="font-medium">
                                            {entry.message}
                                        </span>
                                        <time
                                            dateTime={entry.timestamp}
                                            className="text-kumo-subtle tabular-nums"
                                        >
                                            {timestampFormat.format(
                                                new Date(entry.timestamp),
                                            )}
                                        </time>
                                    </div>
                                    <p className="break-words text-kumo-subtle">
                                        {levels[entry.level]}
                                        {Object.entries(entry.details)
                                            .map(
                                                ([key, value]) =>
                                                    ` · ${key}: ${value}`,
                                            )
                                            .join("")}
                                    </p>
                                </li>
                            ))}
                        </ol>
                    </>
                )}
            </SectionContent>
        </Section>
    );
}
