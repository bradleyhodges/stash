import { useEffect, useRef, useState } from "react";

/**
 * Debounces a value and calls the latest callback when the value settles.
 *
 * `onSettle` is held in a ref, so a caller that rebuilds the callback on every
 * render can change the callback without restarting the timer.
 *
 * The initial value never settles, and a value that returns to the last
 * settled one inside the window settles nothing.
 *
 * @param value - The latest input value.
 * @param delay - The settling period in milliseconds.
 * @param onSettle - An optional callback for a newly settled value.
 *
 * @returns The last settled value.
 */
export const useDebouncedValue = <T>(
    value: T,
    delay: number,
    onSettle?: (value: T) => void,
): T => {
    const [debounced, setDebounced] = useState(value);
    const settledRef = useRef(value);
    const onSettleRef = useRef(onSettle);

    useEffect(() => {
        // Keep callback changes independent of the timer's lifecycle
        onSettleRef.current = onSettle;
    });

    useEffect(() => {
        if (Object.is(value, settledRef.current)) return;

        // Replace the pending timer when the input or delay changes
        const handle = setTimeout(() => {
            settledRef.current = value;
            setDebounced(value);
            onSettleRef.current?.(value);
        }, delay);

        return () => clearTimeout(handle);
    }, [value, delay]);

    return debounced;
};
