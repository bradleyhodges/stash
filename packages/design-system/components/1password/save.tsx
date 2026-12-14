"use client";

import type { OPItemType, SaveRequest } from "@1password/save-button";
import { useEffect, useState } from "react";
import type {} from "./onepassword";

export interface SaveField {
    autocomplete: string;
    value: string;
}

export interface SaveIn1PasswordButtonProps {
    type: OPItemType;
    saveRequest: SaveRequest;
    theme?: "light" | "dark";
    color?: "blue" | "black" | "white";
    padding?: "normal" | "compact" | "none";
    lang?: string;
}

interface PreparedButton {
    request: SaveRequest;
    value?: string;
    activate?: () => void;
}

/** Mounts a fresh vendor button for each request and activates it after it connects. */
export const SaveIn1PasswordButton = ({
    type,
    saveRequest,
    theme = "light",
    color,
    padding = "normal",
    lang,
}: SaveIn1PasswordButtonProps): React.ReactNode => {
    const [button, setButton] = useState<PreparedButton>();

    useEffect(() => {
        let isMounted = true;

        // Register the browser-only element before exposing the request to it
        void import("@1password/save-button")
            .then(({ encodeOPSaveRequest, activateOPButton }) => {
                if (!isMounted) return;

                setButton({
                    request: saveRequest,
                    value: encodeOPSaveRequest(saveRequest),
                    activate: activateOPButton,
                });
            })
            .catch(() => {
                // Report the failure without logging any part of the save request
                if (isMounted) setButton({ request: saveRequest });
            });

        return () => {
            isMounted = false;
        };
    }, [saveRequest]);

    // The extension scans the DOM when notified, so wait for the element to commit
    useEffect(() => {
        if (button?.request === saveRequest && button.value)
            button.activate?.();
    }, [button, saveRequest, type]);

    // The vendor reads the request only when connected. Retire the old element while preparing its replacement
    if (button?.request !== saveRequest) return null;
    if (!button.value)
        return <span role="status">Save in 1Password is unavailable.</span>;

    return (
        <onepassword-save-button
            key={type}
            data-onepassword-type={type}
            value={button.value}
            data-theme={theme}
            class={color === "blue" ? undefined : color}
            padding={padding}
            lang={lang}
        />
    );
};
