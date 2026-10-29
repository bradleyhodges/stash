import type { ThemeProviderProps } from "next-themes";

import { TooltipProvider } from "./components/tooltip";
import { Toaster } from "./components/ui/sonner";
import { ThemeProvider } from "./providers/theme";

type DesignSystemProviderProperties = ThemeProviderProps & {
    privacyUrl?: string;
    termsUrl?: string;
    helpUrl?: string;
};

export const DesignSystemProvider = ({
    children,
    ...properties
}: DesignSystemProviderProperties) => (
    <ThemeProvider {...properties}>
        <TooltipProvider>{children}</TooltipProvider>

        <Toaster position="top-right" richColors={true} />
    </ThemeProvider>
);
