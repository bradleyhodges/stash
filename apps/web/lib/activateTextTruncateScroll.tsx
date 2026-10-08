"use client";

import { useEffect } from "react";
import { activateTextTruncateScroll } from "text-truncate-scroll";

export const ActivateTextTruncateScroll = () => {
    useEffect(() => {
        activateTextTruncateScroll();
    }, []);

    return null;
};
