import { DesignSystemProvider } from "@repo/design-system";
import { font, fonts } from "@repo/design-system/fonts";
import { cn } from "cnfast";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { ActivateTextTruncateScroll } from "@/lib/activateTextTruncateScroll";
import { ErrorBoundary } from "./components/error-boundary";
import { HapticFeedbackBridge } from "./components/haptics/haptic-feedback-bridge";
import { CsrfProvider } from "./context/csrf-provider";
import { TanstackProvider } from "./providers/tanstack";
import { getCsrfToken } from "./utils/csrf";

import "./styles.css";

type RootLayoutProperties = {
    readonly children: ReactNode;
};

const RootLayout = async ({ children }: RootLayoutProperties) => {
    // Get the CSRF token
    const csrfToken = await getCsrfToken();

    return (
        <html
            lang="en"
            className={cn(
                fonts,
                "size-full overflow-x-hidden scroll-smooth bg-[#f2f2f2]!",
            )}
            suppressHydrationWarning
            data-theme="light"
        >
            <body
                className={cn(
                    "relative size-full select-none bg-[#f2f2f2]!",
                    font.Alliance.className,
                )}
                data-theme="light"
            >
                <TanstackProvider>
                    <CsrfProvider csrfToken={csrfToken}>
                        <DesignSystemProvider>
                            <HapticFeedbackBridge />
                            <ErrorBoundary>{children}</ErrorBoundary>
                            <Toaster
                                position="top-right"
                                richColors={true}
                                theme="light"
                            />
                            <ActivateTextTruncateScroll />
                        </DesignSystemProvider>
                    </CsrfProvider>
                </TanstackProvider>
            </body>
        </html>
    );
};

export default RootLayout;
