"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface TickingLabel {
    /** Milliseconds until this label would change, or null once it never can again. */
    ttl: number | null;
}

/** Compare visible own fields without treating the scheduling TTL as rendered content. */
const isUnchanged = (current: TickingLabel, next: TickingLabel): boolean => {
    const entries: [string, unknown][] = Object.entries(current);
    const nextEntries = new Map<string, unknown>(Object.entries(next));

    if (entries.length !== nextEntries.size) {
        return false;
    }

    return entries.every(
        ([key, value]) =>
            key === "ttl" ||
            (nextEntries.has(key) && value === nextEntries.get(key)),
    );
};

/**
 * Recomputes a label only at the moments its text can actually change.
 *
 * Sleeping until the next change rather than polling every second means a page
 * full of relative timestamps costs almost nothing, and a label that has settled
 * for good stops scheduling entirely. Hidden tabs throttle timers unpredictably,
 * so returning to one resyncs rather than trusting the pending timeout.
 *
 * Stays null until mounted: these labels depend on the reader's clock, which the
 * server has no way to know.
 */
export const useTickingLabel = <T extends TickingLabel>(
    compute: (now: number) => T | null,
    /** Changing this restarts the schedule; it stands in for the compute inputs. */
    signature: string,
    enabled = true,
): T | null => {
    const computeRef = useRef(compute);
    useLayoutEffect(() => {
        computeRef.current = compute;
    }, [compute]);

    const [label, setLabel] = useState<T | null>(null);

    // Teardown clears the timer assigned by tick and removes the visibility listener.
    // react-doctor-disable-next-line effect-needs-cleanup
    useEffect(() => {
        if (!enabled) {
            return;
        }

        let timer: ReturnType<typeof setTimeout> | undefined;

        const tick = () => {
            const next = computeRef.current(Date.now());

            // Reusing the previous object when nothing visible changed lets React
            // bail out of the re-render.
            setLabel((current) =>
                current && next && isUnchanged(current, next) ? current : next,
            );

            if (next?.ttl != null && !document.hidden) {
                const delay = Math.min(2_147_483_647, Math.max(next.ttl, 250));
                timer = setTimeout(tick, delay);
            }
        };

        const resync = () => {
            clearTimeout(timer);
            tick();
        };

        tick();
        document.addEventListener("visibilitychange", resync);

        return () => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", resync);
        };
    }, [signature, enabled]);

    return label;
};
