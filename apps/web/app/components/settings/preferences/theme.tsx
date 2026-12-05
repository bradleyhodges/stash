"use client";

import { useTheme } from "@repo/design-system/providers/theme";
import { type ReactElement, useSyncExternalStore } from "react";
import { SelectField } from "../../wealth/forms/select-field";

/** The browser's saved theme is unavailable during server rendering. */
export const ThemePreference = (): ReactElement => {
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
};

const subscribe = () => () => {};
