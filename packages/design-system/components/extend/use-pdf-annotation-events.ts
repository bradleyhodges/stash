"use client";

import type {
    AnnotationCapability,
    AnnotationEvent,
    AnnotationTransferItem,
} from "@embedpdf/plugin-annotation";
import { useEffect, useEffectEvent } from "react";

import { noop } from "./pdf-editor-utils";

/** Deliver annotation snapshots for the current document after its edit activity settles. */
export const usePdfAnnotationEvents = (
    capability: Readonly<AnnotationCapability> | null,
    documentId: string,
    onEvent?: (event: AnnotationEvent) => void,
    onChange?: (items: AnnotationTransferItem[]) => void,
): void => {
    const notifyEvent = useEffectEvent((event: AnnotationEvent) => {
        if (event.documentId === documentId) onEvent?.(event);
    });
    const notifyChange = useEffectEvent(
        (sourceId: string, items: AnnotationTransferItem[]) => {
            if (sourceId === documentId) onChange?.(items);
        },
    );
    const exportChanges = Boolean(onChange);
    const subscribed = Boolean(onEvent || onChange);

    useEffect(() => {
        if (!capability || !documentId || !subscribed) return;

        // EmbedPDF creates a fresh scope per call. Acquire one for the entire document subscription.
        const annotation = capability.forDocument(documentId);
        let timer: number | undefined;
        let revision = 0;
        const unsubscribe = annotation.onAnnotationEvent((event) => {
            notifyEvent(event);
            if (!exportChanges || event.type === "loaded" || !event.committed)
                return;

            const requestedRevision = ++revision;
            window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                annotation.exportAnnotations().wait((items) => {
                    if (requestedRevision === revision)
                        notifyChange(documentId, items);
                }, noop);
            }, 400);
        });

        return () => {
            // A worker may still finish an older export after the source changes.
            revision++;
            window.clearTimeout(timer);
            unsubscribe();
        };
    }, [capability, documentId, exportChanges, subscribed]);
};
