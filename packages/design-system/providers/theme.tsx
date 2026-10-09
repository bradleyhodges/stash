"use client";

import type { ThemeProviderProps } from "next-themes";
import { ThemeProvider as NextThemeProvider } from "next-themes";

export { useTheme } from "next-themes";

export const ThemeProvider = ({
    children,
    ...properties
}: ThemeProviderProps) => (
    <NextThemeProvider
        {...properties}
        attribute={["class", "data-mode", "data-theme"]}
        defaultTheme="light"
        enableSystem
        disableTransitionOnChange
    >
        {children}
    </NextThemeProvider>
);
