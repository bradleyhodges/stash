"use client";

import { useEffect } from "react";

export const SetBrowserTitle = ({ title }: { title: string }) => {
    useEffect(() => {
        document.title = title;
    }, [title]);

    return null;
};

export default SetBrowserTitle;
