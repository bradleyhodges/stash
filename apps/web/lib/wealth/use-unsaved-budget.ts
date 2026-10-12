"use client";

import { useUnsavedChanges } from "./use-unsaved-changes";

/** Join the same navigation guard as open forms, including nested matching drafts. */
export function useUnsavedBudget(dirty: boolean) {
    useUnsavedChanges(() => dirty);
}
