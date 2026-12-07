"use client";

import { IconDownload } from "@tabler/icons-react";
import type * as React from "react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { cn } from "../lib/utils";
import { Spinner } from "./spinner";
import { Button } from "./ui/button";
import {
    CodeBlockActions as BaseCodeBlockActions,
    CodeBlockCopyButton as BaseCodeBlockCopyButton,
} from "./ui/code-block";

export * from "./ui/code-block";

const CODE_BLOCK_ACTION_CLASSES =
    "h-7 min-h-[unset]! w-7 shrink-0 grow-0 border-none bg-transparent! p-0 text-gray-500 ring-0! hover:bg-foreground/5! hover:text-primary dark:hover:bg-foreground/10!";

export const CodeBlockCopyButton = ({
    className,
    ...props
}: React.ComponentProps<
    typeof BaseCodeBlockCopyButton
>): React.ReactElement => {
    return (
        <BaseCodeBlockCopyButton
            data-haptic="light"
            className={cn(CODE_BLOCK_ACTION_CLASSES, className)}
            {...props}
        />
    );
};

/** Downloads the displayed text using the supplied file name. */
export const CodeBlockDownloadButton = ({
    className,
    value,
    fileName = "code.txt",
    variant = "ghost",
    size = "icon-xs",
    onClick,
    ...props
}: React.ComponentProps<typeof BaseCodeBlockCopyButton> & {
    value: string;
    fileName?: string;
}): React.ReactElement => {
    const [downloading, setDownloading] = useState(false);

    /** Gives the browser a local text file and always releases its object URL. */
    const download = useCallback((): void => {
        setDownloading(true);

        let url: string | undefined;
        try {
            url = URL.createObjectURL(
                new Blob([value], { type: "text/plain" }),
            );
            const link = document.createElement("a");
            link.href = url;
            link.download = fileName;
            link.click();
        } catch (error) {
            toast.error("Failed to download code block");
            console.error(error);
        } finally {
            if (url) URL.revokeObjectURL(url);
            setDownloading(false);
        }
    }, [value, fileName]);

    return (
        <Button
            data-haptic="light"
            className={cn(CODE_BLOCK_ACTION_CLASSES, className)}
            disabled={downloading}
            data-slot="code-block-copy-button"
            data-downloaded={downloading || undefined}
            variant={variant}
            size={size}
            aria-label={downloading ? "Downloading" : "Download as text"}
            onClick={(event) => {
                onClick?.(event);
                download();
            }}
            {...props}
        >
            {downloading ? (
                <Spinner className="size-3 text-primary" />
            ) : (
                <IconDownload strokeWidth={3} className="size-3" />
            )}
        </Button>
    );
};

export const CodeBlockActions = ({
    className,
    ...props
}: React.ComponentProps<typeof BaseCodeBlockActions>): React.ReactElement => {
    return (
        <BaseCodeBlockActions
            className={cn("h-7 grow-0", className)}
            {...props}
        />
    );
};
