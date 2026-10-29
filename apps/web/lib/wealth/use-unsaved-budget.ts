"use client";

import { toast } from "sonner";

import { useUnsavedChanges } from "./use-unsaved-changes";

/** Join the same navigation guard as open forms, including nested matching drafts. */
export function useUnsavedBudget(
    dirty: boolean,
    onDiscard?: () => void,
    saving = false,
) {
    useUnsavedChanges(
        () => dirty,
        true,
        (destination, current) => {
            const tab = (url: URL) =>
                url.hash === "#items"
                    ? "items"
                    : url.hash === "#overview" || !url.hash
                      ? "overview"
                      : null;
            if (
                destination.pathname !== "/budget" ||
                !tab(destination) ||
                tab(destination) === tab(current)
            )
                return true;
            if (
                !window.confirm(
                    "Discard your unsaved budget changes and switch tabs?",
                )
            )
                return false;
            onDiscard?.();

            return true;
        },
        {
            isBlocked: () => saving,
            onBlocked: () =>
                toast.info(
                    "Your budget is still saving. Please wait before leaving.",
                    {
                        id: "budget-saving-navigation",
                    },
                ),
        },
    );
}
