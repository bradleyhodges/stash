"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** Toggle a chart selection once per event, even when React replays renders. */
export function useChartSelection(
    initialKey: string | null,
    onChange?: (key: string | null) => void,
) {
    const [selectedKey, setSelectedKey] = useState(initialKey);
    const selection = useRef(initialKey);
    const notify = useRef(onChange);
    useLayoutEffect(() => {
        notify.current = onChange;
    }, [onChange]);

    const toggle = useCallback((key: string) => {
        const next = selection.current === key ? null : key;
        selection.current = next;
        setSelectedKey(next);
        notify.current?.(next);
    }, []);

    return [selectedKey, toggle] as const;
}
