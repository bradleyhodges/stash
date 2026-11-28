"use client";

import type {
    ApplicationLogEntry,
    ApplicationLogPage,
} from "@repo/observability/log-record";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, useSyncExternalStore } from "react";

interface State {
    entries: ApplicationLogEntry[];
    /** Remount the animated rows immediately when their underlying log is invalidated. */
    generation: number;
    status:
        | "loading"
        | "ready"
        | "empty"
        | "unavailable"
        | "reconnecting"
        | "denied";
    message: string | null;
    rotated: boolean;
    cursor: string | null;
    failures: number;
    pollAfter: number | false;
}

const initialState: State = {
    entries: [],
    generation: 0,
    status: "loading",
    message: null,
    rotated: false,
    cursor: null,
    failures: 0,
    pollAfter: false,
};

/** Merge one cursor page and keep the most recent entries across file streams. */
const update = (state: State, page: ApplicationLogPage): State => {
    const existing = page.reset ? [] : state.entries;
    const seen = new Set(existing.map((entry) => entry.id));

    return {
        generation: page.reset ? state.generation + 1 : state.generation,
        entries: [
            ...existing,
            ...page.entries.filter((entry) => !seen.has(entry.id)),
        ]
            .sort((left, right) =>
                left.timestamp.localeCompare(right.timestamp),
            )
            .slice(-500),
        status: page.state,
        message: null,
        rotated: page.reset || state.rotated,
        cursor: page.cursor,
        failures: 0,
        pollAfter:
            page.state === "unavailable" ? 15_000 : page.hasMore ? 250 : 2_000,
    };
};

/** Advance the cursor only when the query can publish the corresponding rows. */
const poll = async (state: State, signal: AbortSignal): Promise<State> => {
    let cursor = state.cursor;

    try {
        const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
        const response = await fetch(`/api/admin/logs${query}`, {
            cache: "no-store",
            credentials: "same-origin",
            signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        });
        signal.throwIfAborted();

        // Access can be revoked between two successful pages.
        if (response.status === 401 || response.status === 403) {
            return {
                ...initialState,
                generation: state.generation + 1,
                status: "denied",
                message:
                    "Administrator access is required to view application logs.",
                rotated: state.rotated,
            };
        }

        if (response.status === 400) cursor = null;
        if (!response.ok) throw new Error("Application log request failed");
        const page = (await response.json()) as ApplicationLogPage;
        signal.throwIfAborted();
        return update(state, page);
    } catch {
        signal.throwIfAborted();
        const failures = state.failures + 1;

        return {
            ...state,
            status: "reconnecting",
            message: "Connection interrupted. Retrying automatically…",
            cursor,
            failures,
            pollAfter: Math.min(30_000, 2_000 * 2 ** Math.min(failures, 4)),
        };
    }
};

/** Stop scheduling polls when the tab is hidden and catch up when it returns. */
const subscribeToVisibility = (onChange: () => void): (() => void) => {
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
};

const readVisibility = () => !document.hidden;
const readServerVisibility = () => false;

/** Keep one abortable cursor query per mounted administrative log viewer. */
export const useApplicationLogs = () => {
    const queryClient = useQueryClient();
    const queryKey = ["application-log-stream", useId()];
    const [paused, setPaused] = useState(false);
    const visible = useSyncExternalStore(
        subscribeToVisibility,
        readVisibility,
        readServerVisibility,
    );
    const query = useQuery({
        queryKey,
        queryFn: ({ signal }) =>
            poll(
                queryClient.getQueryData<State>(queryKey) ?? initialState,
                signal,
            ),
        enabled: (query) =>
            !paused && visible && query.state.data?.status !== "denied",
        refetchInterval: (query) => query.state.data?.pollAfter ?? false,
        refetchIntervalInBackground: true,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: false,
        networkMode: "always",
        structuralSharing: false,
        gcTime: 0,
    });

    const changePaused = (next: boolean): void => {
        if (next) void queryClient.cancelQueries({ queryKey, exact: true });
        setPaused(next);
    };

    const retry = (): void => {
        if (paused || !visible) return;
        queryClient.setQueryData<State>(queryKey, (state) =>
            state?.failures ? { ...state, failures: 0 } : state,
        );
        void query.refetch();
    };

    return {
        ...(query.data ?? initialState),
        paused,
        setPaused: changePaused,
        retry,
    };
};
