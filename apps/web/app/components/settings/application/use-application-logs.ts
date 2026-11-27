"use client";

import type {
    ApplicationLogEntry,
    ApplicationLogPage,
} from "@repo/observability/log-record";
import { useEffect, useReducer, useRef, useState } from "react";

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
}
type Action =
    | { page: ApplicationLogPage }
    | { status: State["status"]; message: string };

function update(state: State, action: Action): State {
    if (!("page" in action))
        return {
            ...state,
            ...action,
            entries: action.status === "denied" ? [] : state.entries,
            generation:
                action.status === "denied"
                    ? state.generation + 1
                    : state.generation,
        };
    const page = action.page;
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
    };
}

/** Sequential cursor polling bounds memory and never overlaps file requests. */
export function useApplicationLogs() {
    const [paused, setPaused] = useState(false);
    const cursorRef = useRef<string | null>(null);
    const [attempt, retry] = useReducer((value: number) => value + 1, 0);
    const [state, dispatch] = useReducer(update, {
        entries: [],
        generation: 0,
        status: "loading",
        message: null,
        rotated: false,
    });
    useEffect(() => {
        if (paused) return;
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let failures = 0;
        let pending = false;
        let stopped = false;
        async function poll() {
            if (
                controller.signal.aborted ||
                document.hidden ||
                pending ||
                stopped
            )
                return;
            pending = true;
            let delay = 2000;
            try {
                const query = cursorRef.current
                    ? `?cursor=${encodeURIComponent(cursorRef.current)}`
                    : "";
                const response = await fetch(`/api/admin/logs${query}`, {
                    cache: "no-store",
                    credentials: "same-origin",
                    signal: AbortSignal.any([
                        controller.signal,
                        AbortSignal.timeout(15_000),
                    ]),
                });

                // A paused or replaced poll must not clear the resumed cursor or deny access.
                if (controller.signal.aborted) return;
                if (response.status === 401 || response.status === 403) {
                    stopped = true;
                    dispatch({
                        status: "denied",
                        message:
                            "Administrator access is required to view application logs.",
                    });

                    return;
                }
                if (response.status === 400) cursorRef.current = null;
                if (!response.ok) throw new Error("unavailable");
                const page = (await response.json()) as ApplicationLogPage;
                if (controller.signal.aborted) return;
                cursorRef.current = page.cursor;
                failures = 0;
                dispatch({ page });
                if (page.state === "unavailable") delay = 15_000;
                else if (page.hasMore) delay = 250;
            } catch {
                if (controller.signal.aborted) return;
                failures++;
                delay = Math.min(30_000, 2000 * 2 ** Math.min(failures, 4));
                dispatch({
                    status: "reconnecting",
                    message: "Connection interrupted. Retrying automatically…",
                });
            } finally {
                pending = false;
                if (!controller.signal.aborted && !stopped)
                    timer = setTimeout(poll, delay);
            }
        }
        function visibilityChanged() {
            clearTimeout(timer);
            if (!document.hidden) void poll();
        }
        document.addEventListener("visibilitychange", visibilityChanged);
        void poll();

        return () => {
            controller.abort();
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", visibilityChanged);
        };
    }, [paused, attempt]);

    return { ...state, paused, setPaused, retry };
}
