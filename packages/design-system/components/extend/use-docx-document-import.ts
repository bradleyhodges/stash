"use client";

import type { DocxEditorController } from "@extend-ai/react-docx";
import { type RefObject, useEffect, useRef, useState } from "react";

import {
    documentSizeMessage,
    MAX_DOCX_IMPORT_BYTES,
} from "./document-import-limits";
import { useDocumentFile } from "./use-document-source";

interface DocxDocumentImportOptions {
    editor: Pick<
        DocxEditorController,
        "importDocxFile" | "importError" | "status"
    >;
    file: File | undefined;
    url: string | undefined;
    name: string;
    setActivePage: (page: number) => void;
    setReportedPageCount: (count: number) => void;
    viewportRef: RefObject<HTMLDivElement | null>;
}

/** Tracks the selected source through acquisition and serial import into one mutable DOCX controller. */
export const useDocxDocumentImport = ({
    editor: { importDocxFile, importError, status },
    file,
    url,
    name,
    setActivePage,
    setReportedPageCount,
    viewportRef,
}: DocxDocumentImportOptions): {
    isLoadingDocument: boolean;
    loadError?: string;
} => {
    const remote = useDocumentFile(
        file ? undefined : url,
        name,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    const source = file ?? remote.file;
    const oversized = !!source && source.size > MAX_DOCX_IMPORT_BYTES;
    const queue = useRef<Promise<void> | null>(null);
    const [completed, setCompleted] = useState<{
        source: File;
        error?: string;
    } | null>(null);

    useEffect(() => {
        setCompleted(null);
        if (!source || oversized) return;

        let current = true;
        // The importer replaces a shared editor model. Finish an in-flight call before starting its successor.
        const runImport = async (): Promise<void> => {
            if (!current) return;
            setReportedPageCount(0);
            try {
                await importDocxFile(source);
                if (!current) return;
                setActivePage(1);
                viewportRef.current?.scrollTo({ top: 0, left: 0 });
                setCompleted({ source });
            } catch (error) {
                if (current)
                    setCompleted({
                        source,
                        error:
                            error instanceof Error
                                ? error.message
                                : "Unknown DOCX load error",
                    });
            }
        };
        queue.current = (queue.current ?? Promise.resolve()).then(
            runImport,
            runImport,
        );

        return () => {
            current = false;
        };
    }, [
        source,
        oversized,
        importDocxFile,
        setActivePage,
        setReportedPageCount,
        viewportRef,
    ]);

    // Remote status is already reactive. Never show an earlier import's error or page while its replacement loads.
    if (oversized)
        return {
            isLoadingDocument: false,
            loadError: documentSizeMessage(
                "A DOCX document",
                MAX_DOCX_IMPORT_BYTES,
            ),
        };
    if (!source)
        return {
            isLoadingDocument: remote.isLoading,
            loadError: remote.error?.message,
        };
    if (completed?.source !== source) return { isLoadingDocument: true };

    // The SDK publishes parser failures through its controller even when its import promise resolves.
    const sdkError = importError
        ? `Failed to load file: ${importError.message}`
        : status.startsWith("Failed to load file") ||
            status === "Only .docx files are supported"
          ? status
          : undefined;
    return { isLoadingDocument: false, loadError: completed.error ?? sdkError };
};
