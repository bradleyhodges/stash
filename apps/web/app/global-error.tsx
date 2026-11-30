"use client";

import { Button } from "@repo/design-system/components/button";
import { fonts } from "@repo/design-system/fonts";
import { captureSentryException } from "@repo/observability/error";
import { useEffect, useState } from "react";

interface GlobalErrorProperties {
    readonly error: Error & { digest?: string };
    readonly reset: () => void;
}

const GlobalError = ({ error, reset }: GlobalErrorProperties) => {
    const [eventId, setEventId] = useState<string | null>(null);

    useEffect(() => {
        const capturedEventId = captureSentryException(error, {
            tags: {
                boundary: "portal.global",
                digest: error.digest,
            },
            contexts: {
                nextjs: {
                    digest: error.digest,
                },
            },
        });
        setEventId(capturedEventId);
    }, [error]);

    return (
        <html lang="en" className={fonts}>
            <body className="min-h-screen bg-surface-secondary text-gray-950">
                <main className="flex min-h-screen items-center justify-center px-6 py-12">
                    <section className="w-full max-w-lg rounded-lg border border-red-200 bg-white p-8 shadow-sm">
                        <p className="text-sm font-semibold tracking-wide text-red-600 uppercase">
                            Portal error
                        </p>
                        <h1 className="mt-3 text-3xl font-semibold">
                            We could not load this page.
                        </h1>
                        <p className="mt-4 text-sm leading-6 text-gray-600">
                            The issue has been captured for review. Try again
                            now, or come back shortly if the page keeps failing.
                        </p>
                        {eventId ? (
                            <p className="mt-4 rounded-md bg-gray-50 p-3 font-mono text-xs text-gray-600">
                                Reference: {eventId}
                            </p>
                        ) : null}
                        <Button className="mt-6" onClick={() => reset()}>
                            Try again
                        </Button>
                    </section>
                </main>
            </body>
        </html>
    );
};

export default GlobalError;
