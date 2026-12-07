import "./styles.css";

import { DesignSystemProvider } from "@repo/design-system";
import { font, fonts } from "@repo/design-system/fonts";
import { cn } from "cnfast";
import type { ReactNode } from "react";

import { ActivateTextTruncateScroll } from "@/lib/activateTextTruncateScroll";

import { ErrorBoundary } from "./components/error-boundary";
import { HapticFeedbackBridge } from "./components/haptics/haptic-feedback-bridge";
import { CsrfProvider } from "./context/csrf-provider";
import { MaintenanceProvider } from "./hooks/use-maintenance-mode";
import { getCsrfToken } from "./utils/csrf";

interface RootLayoutProperties {
    readonly children: ReactNode;
}

const RootLayout = async ({ children }: RootLayoutProperties) => {
    // Get the CSRF token
    const csrfToken = await getCsrfToken();

    return (
        <html
            lang="en"
            data-scroll-behavior="smooth"
            className={cn(
                fonts,
                "typeset typeset-app bg-kumo-base size-full overflow-x-hidden scroll-smooth",
            )}
            suppressHydrationWarning
        >
            <head>
                <base href="/" />
            </head>
            <body
                className={cn(
                    "bg-kumo-base relative size-full",
                    font.inter.className,
                )}
            >
                <CsrfProvider csrfToken={csrfToken}>
                    <DesignSystemProvider>
                        <HapticFeedbackBridge />
                        <ErrorBoundary>
                            <MaintenanceProvider>
                                {children}
                            </MaintenanceProvider>
                        </ErrorBoundary>
                        <ActivateTextTruncateScroll />
                    </DesignSystemProvider>
                </CsrfProvider>
            </body>
        </html>
    );
};

export default RootLayout;
