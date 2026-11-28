"use client";

import { useEffect, useRef } from "react";

/** Keep key bytes out of React/query state; release the URL on replacement, failure, timeout or unmount. */
export function useRecoveryDownload() {
    const downloadUrl = useRef<string | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(
        () => () => {
            clearTimeout(timer.current);
            if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
        },
        [],
    );

    return (blob: Blob) => {
        clearTimeout(timer.current);
        if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
        // The timer releases this URL, with immediate cleanup on failure or unmount.
        // react-doctor-disable-next-line no-create-object-url-without-revoke
        const url = URL.createObjectURL(blob);
        downloadUrl.current = url;
        timer.current = setTimeout(() => {
            URL.revokeObjectURL(url);
            if (downloadUrl.current === url) downloadUrl.current = null;
        }, 1000);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "stash-recovery-key.json";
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
}
