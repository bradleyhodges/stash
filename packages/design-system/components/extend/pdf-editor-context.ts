"use client";

import * as React from "react";

import type { PdfEditorContextValue } from "./pdf-editor-model";

const PdfEditorContext = React.createContext<PdfEditorContextValue | null>(
    null,
);

export const PdfEditorContextProvider = PdfEditorContext.Provider;

export function usePdfEditor() {
    const context = React.useContext(PdfEditorContext);
    if (!context) {
        throw new Error("usePdfEditor must be used inside a PDFEditor.");
    }

    return context;
}

export type PdfEditorScrollAreaViewportResolver = (
    container: HTMLDivElement,
) => HTMLDivElement | null;

export const DEFAULT_SCROLL_AREA_VIEWPORT_SELECTOR =
    '[data-slot="scroll-area-viewport"]';

export function resolveDefaultScrollAreaViewport(container: HTMLDivElement) {
    return container.querySelector<HTMLDivElement>(
        DEFAULT_SCROLL_AREA_VIEWPORT_SELECTOR,
    );
}

export const PdfEditorScrollAreaResolverContext =
    React.createContext<PdfEditorScrollAreaViewportResolver>(
        resolveDefaultScrollAreaViewport,
    );
