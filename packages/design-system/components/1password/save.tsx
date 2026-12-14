"use client";

import type { SaveRequest } from "@1password/save-button";
import { useEffect, useState } from "react";

export interface SaveField {
    autocomplete: string;
    value: string;
}

export interface SaveIn1PasswordButtonProps {
    type: "login" | "credit-card" | "crypto-wallet";
    saveRequest: SaveRequest;
    theme?: "light" | "dark";
    color?: "blue" | "black" | "white";
    padding?: "normal" | "compact" | "none";
    lang?: string;
}

export const SaveIn1PasswordButton = ({
    type,
    saveRequest,
    theme = "light",
    color,
    padding = "normal",
    lang,
}: SaveIn1PasswordButtonProps): React.ReactNode => {
    const [encodedValue, setEncodedValue] = useState<string | undefined>(
        undefined,
    );

    useEffect(() => {
        // Set the component as mounted on first render
        let isMounted = true;

        /**
         * Initialises the 1Password save button.
         *
         * @returns {Promise<void>}
         */
        const initButton = async (): Promise<void> => {
            // Dynamically import on the client to avoid Next.js SSR issues
            const { encodeOPSaveRequest, activateOPButton } = await import(
                "@1password/save-button"
            );

            // If the component is unmounted, do not proceed
            if (!isMounted) return;

            // Encode the save request
            const encoded = encodeOPSaveRequest(saveRequest);
            setEncodedValue(encoded);

            // Required for SPAs / Next.js client routing so the 1Password extension enables the button
            requestAnimationFrame(() => activateOPButton());
        };

        // Initialise the 1Password save button
        initButton();

        // Set the component as unmounted on unmount
        return () => {
            isMounted = false;
        };
    }, [saveRequest]);

    // If the encoded value is not set, do not render the component
    if (!encodedValue) return null;

    return (
        <onepassword-save-button
            data-onepassword-type={type}
            value={encodedValue}
            data-theme={theme}
            class={color === "blue" ? undefined : color}
            padding={padding}
            lang={lang}
        />
    );
};
