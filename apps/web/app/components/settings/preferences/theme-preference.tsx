"use client";

import { useTheme } from "@repo/design-system/providers/theme";
import { useSyncExternalStore } from "react";

import { SelectField } from "../../wealth/forms/select-field";

const subscribe = () => () => {};

/** The browser's saved theme is unavailable during server rendering. */
export function ThemePreference() {
    const { theme, setTheme } = useTheme();
    const mounted = useSyncExternalStore(
        subscribe,
        () => true,
        () => false,
    );

    return (
        <SelectField
            label="Colour theme"
            value={mounted ? (theme ?? "system") : "system"}
            onValueChange={(value) => setTheme(value)}
            disabled={!mounted}
        >
            <option value="system">Use device setting</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
        </SelectField>
    );
}
