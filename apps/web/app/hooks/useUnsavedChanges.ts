import { useCallback, useEffect } from "react";
import { type BlockerFunction, useBlocker } from "react-router";

/**
 * Warns about losing edits during an in-app navigation or when closing the tab.
 *
 * @param isDirty - Whether the page contains unsaved edits.
 *
 * @returns The router blocker used by the in-app confirmation UI.
 */
export const useUnsavedChanges = (
    isDirty: boolean,
): ReturnType<typeof useBlocker> => {
    const shouldBlock = useCallback<BlockerFunction>(
        ({ currentLocation, nextLocation }) =>
            isDirty && currentLocation.pathname !== nextLocation.pathname,
        [isDirty],
    );
    const blocker = useBlocker(shouldBlock);

    // Release a pending navigation when saving clears the unsaved changes
    useEffect(() => {
        if (blocker.state === "blocked" && !isDirty) blocker.reset();
    }, [blocker, isDirty]);

    useEffect(() => {
        if (!isDirty) return;

        const warn = (event: BeforeUnloadEvent): void => {
            event.preventDefault();
            // Older Chromium also needs the legacy return value to show the prompt
            event.returnValue = "";
        };

        window.addEventListener("beforeunload", warn);

        return () => window.removeEventListener("beforeunload", warn);
    }, [isDirty]);

    return blocker;
};
