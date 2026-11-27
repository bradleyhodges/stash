"use client";

import * as React from "react";

import { usePdfPageChange } from "./use-pdf-page-change";

export type ThumbnailSelectionMode = "replace" | "toggle" | "range";
/** Builds a contiguous selection for either direction of a Shift-click. */
const getPageIndexRange = (from: number, to: number): Set<number> => {
    const start = Math.min(from, to);
    const end = Math.max(from, to);
    const range = new Set<number>();
    for (let pageIndex = start; pageIndex <= end; pageIndex += 1) {
        range.add(pageIndex);
    }

    return range;
};
/**
 * Keeps range and toggle selections stable during thumbnail navigation while ordinary scrolling selects the active page.
 * The ref gives rotation commands the latest selection even before React commits its visual state.
 */
export const usePdfThumbnailSelection = (
    documentId: string,
    activePage: number,
    numPages: number,
    scrollToPage: (page: number) => void,
) => {
    // The viewer is keyed by document ID, so a replacement starts with its own selection and anchor.
    const [selectedPageIndexes, setSelectedPageIndexes] = React.useState(
        () =>
            new Set<number>(numPages > 0 ? [Math.max(0, activePage - 1)] : []),
    );
    const selectedPageIndexesRef = React.useRef(selectedPageIndexes);
    const selectionAnchorPageIndexRef = React.useRef<number | null>(null);
    const requestedPageIndexRef = React.useRef<number | null>(null);

    // Follow distinct SDK page changes. A thumbnail-initiated jump preserves its chosen range.
    usePdfPageChange(
        numPages ? documentId : null,
        Math.max(1, activePage),
        (page) => {
            const index = page - 1;
            const requested = requestedPageIndexRef.current;
            requestedPageIndexRef.current = null;
            if (requested === index) return;

            selectionAnchorPageIndexRef.current = index;
            const current = selectedPageIndexesRef.current;
            if (current.size === 1 && current.has(index)) return;
            const next = new Set([index]);
            selectedPageIndexesRef.current = next;
            setSelectedPageIndexes(next);
        },
    );

    // Interpret pointer and keyboard selection modes against the most recent range anchor.
    const selectThumbnailPage = React.useCallback(
        (pageNumber: number, mode: ThumbnailSelectionMode) => {
            const pageIndex = pageNumber - 1;
            if (pageIndex < 0 || pageIndex >= numPages) return;
            requestedPageIndexRef.current = pageIndex;
            let nextSelection: Set<number>;
            if (mode === "range") {
                const anchorPageIndex =
                    selectionAnchorPageIndexRef.current ??
                    (activePage > 0 ? activePage - 1 : pageIndex);
                nextSelection = getPageIndexRange(anchorPageIndex, pageIndex);
            } else if (mode === "toggle") {
                nextSelection = new Set(selectedPageIndexesRef.current);
                if (nextSelection.has(pageIndex)) {
                    nextSelection.delete(pageIndex);
                } else {
                    nextSelection.add(pageIndex);
                }
                selectionAnchorPageIndexRef.current = pageIndex;
            } else {
                nextSelection = new Set([pageIndex]);
                selectionAnchorPageIndexRef.current = pageIndex;
            }
            selectedPageIndexesRef.current = nextSelection;
            setSelectedPageIndexes(nextSelection);
            scrollToPage(pageNumber);
        },
        [activePage, numPages, scrollToPage],
    );

    return { selectedPageIndexes, selectedPageIndexesRef, selectThumbnailPage };
};
