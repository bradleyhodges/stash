"use client";

import { IconDownload } from "@tabler/icons-react";
import type * as React from "react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { cn } from "../lib/utils";
import { Button } from "./button";
import { Spinner } from "./spinner";
import {
    CodeBlockActions as BaseCodeBlockActions,
    CodeBlockCopyButton as BaseCodeBlockCopyButton,
} from "./ui/code-block";

export * from "./ui/code-block";

export function CodeBlockCopyButton({
    className,
    ...props
}: React.ComponentProps<typeof BaseCodeBlockCopyButton>) {
    return (
        <BaseCodeBlockCopyButton
            data-haptic="light"
            className={cn(
                "h-7 min-h-[unset]! w-7 shrink-0 grow-0 border-none bg-transparent! p-0 text-gray-500 ring-0! hover:bg-foreground/5! hover:text-primary dark:hover:bg-foreground/10!",
                className,
            )}
            {...props}
        />
    );
}

export function CodeBlockDownloadButton({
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
}) {
    const [downloading, setDownloading] = useState(false);

    const download = useCallback(() => {
        setDownloading(true);
        try {
            const url = URL.createObjectURL(
                new Blob([value], { type: "text/plain" }),
            );
            const link = document.createElement("a");
            link.href = url;
            link.download = fileName;
            link.click();
            URL.revokeObjectURL(url);
        } catch (error) {
            toast.error("Failed to download code block");
            console.error(error);
        } finally {
            setDownloading(false);
        }
    }, [value, fileName]);

    return (
        <Button
            data-haptic="light"
            className={cn(
                "h-7 min-h-[unset]! w-7 shrink-0 grow-0 border-none bg-transparent! p-0 text-gray-500 ring-0! hover:bg-foreground/5! hover:text-primary dark:hover:bg-foreground/10!",
                className,
            )}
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
}

export function CodeBlockActions({
    className,
    ...props
}: React.ComponentProps<typeof BaseCodeBlockActions>) {
    return (
        <BaseCodeBlockActions
            className={cn("h-7 grow-0", className)}
            {...props}
        />
    );
}
