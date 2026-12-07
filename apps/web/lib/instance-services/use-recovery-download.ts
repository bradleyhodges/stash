"use client";

import { useEffect, useRef } from "react";

const RECOVERY_KEY_FILENAME = "stash-recovery-key.json";
const URL_RELEASE_DELAY_MS = 1_000;

/**
 * Downloads a recovery key through a short-lived object URL without retaining its bytes in state.
 *
 * @returns A callback accepting the key blob, with URL cleanup tied to the view's lifetime.
 */
export const useRecoveryDownload = (): ((blob: Blob) => void) => {
    const downloadUrl = useRef<string | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(
        () => () => {
            clearTimeout(timer.current);
            if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
        },
        [],
    );

    return (blob: Blob): void => {
        // A replacement download can release the previous URL immediately
        clearTimeout(timer.current);
        if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);

        // Keep the URL alive briefly for the browser to begin the download
        // react-doctor-disable-next-line no-create-object-url-without-revoke
        const url = URL.createObjectURL(blob);
        downloadUrl.current = url;
        timer.current = setTimeout(() => {
            URL.revokeObjectURL(url);
            if (downloadUrl.current === url) downloadUrl.current = null;
        }, URL_RELEASE_DELAY_MS);

        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = RECOVERY_KEY_FILENAME;
        document.body.append(anchor);
        try {
            anchor.click();
        } catch (cause) {
            clearTimeout(timer.current);
            URL.revokeObjectURL(url);
            downloadUrl.current = null;
            throw cause;
        } finally {
            anchor.remove();
        }
    };
};
