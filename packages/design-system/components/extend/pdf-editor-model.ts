"use client";

import type { DocumentPermissions } from "@embedpdf/core/react";
import type {
    PdfAnnotationObject,
    PdfDocumentObject,
    Rect,
    Size,
} from "@embedpdf/models";
import type { CaptureAreaEvent } from "@embedpdf/plugin-capture/react";
import type * as React from "react";

export type PdfEditorMode = "view" | "annotate" | "sign" | "forms" | "redact";

export type PdfEditorLeftPanel =
    | "thumbnails"
    | "outline"
    | "attachments"
    | "pages";

export type PdfEditorRightPanel =
    | "properties"
    | "comments"
    | "redactions"
    | "stamps"
    | "signatures"
    | "forms";

export interface PdfEditorFeatureFlags {
    /** Text markup, drawing, shapes, text boxes, notes, links, and image stamps. */
    annotate?: boolean;
    /** Mark text or areas for redaction and permanently apply them. */
    redact?: boolean;
    /** Fill AcroForm fields and design new form widgets. */
    forms?: boolean;
    /** Draw, type, or upload signatures and initials, then place them. */
    sign?: boolean;
    /** Rubber stamp libraries and custom stamps. */
    stamps?: boolean;
    /** Rotate, reorder, delete, insert, extract, and merge pages. */
    pages?: boolean;
    /** Password protection and permission restrictions. */
    security?: boolean;
    print?: boolean;
    /** Area screenshot capture. */
    capture?: boolean;
    /** Bookmark outline sidebar. */
    outline?: boolean;
    /** Embedded file attachments sidebar. */
    attachments?: boolean;
    /** Comment threads sidebar. */
    comments?: boolean;
    fullscreen?: boolean;
}

export type PdfEditorResolvedFeatures = Required<PdfEditorFeatureFlags>;

export const PDF_EDITOR_DEFAULT_FEATURES: PdfEditorResolvedFeatures = {
    annotate: true,
    redact: true,
    forms: true,
    sign: true,
    stamps: true,
    pages: true,
    security: true,
    print: true,
    capture: true,
    outline: true,
    attachments: true,
    comments: true,
    fullscreen: true,
};

export interface PdfEditorNormalizedRect {
    top: number;
    left: number;
    width: number;
    height: number;
}

export interface PdfEditorSelectionPage {
    pageIndex: number;
    pageNumber: number;
    pageSize: Size;
    /** Bounding box in PDF points (origin top-left). */
    rect: Rect;
    /** Per-line rectangles in PDF points. */
    rects: Rect[];
    normalizedRect: PdfEditorNormalizedRect;
    normalizedRects: PdfEditorNormalizedRect[];
}

export type PdfEditorSelectionPayload = PdfEditorSelectionPage & {
    documentId: string;
    /** The selected text across all pages, joined with newlines. */
    text: string;
    /** Every page that the selection spans (usually one). */
    pages: PdfEditorSelectionPage[];
};

export interface PdfEditorSelectionAction {
    id: string;
    label: string;
    icon?: React.ReactNode;
    /** Called with page coordinates and the selected text. */
    onSelect?: (payload: PdfEditorSelectionPayload) => void;
    /** Keep the text selected after the action runs. Defaults to false. */
    keepSelection?: boolean;
}

export type PdfEditorDialogRequest =
    | {
          type: "print";
      }
    | {
          type: "security";
      }
    | {
          type: "properties";
      }
    | {
          type: "shortcuts";
      }
    | {
          type: "signature";
      }
    | {
          type: "link";
          source: "annotation" | "selection";
      }
    | {
          type: "confirm";
          title: string;
          description?: string;
          confirmLabel?: string;
          destructive?: boolean;
          onConfirm: () => void;
      };

export type PdfEditorNoticeTone = "info" | "success" | "error";

export interface PdfEditorContextValue {
    documentId: string;
    document: PdfDocumentObject | null;
    fileName: string;
    mode: PdfEditorMode;
    setMode: (mode: PdfEditorMode) => void;
    leftPanel: PdfEditorLeftPanel | null;
    setLeftPanel: (panel: PdfEditorLeftPanel | null) => void;
    toggleLeftPanel: (panel: PdfEditorLeftPanel) => void;
    rightPanel: PdfEditorRightPanel | null;
    setRightPanel: (panel: PdfEditorRightPanel | null) => void;
    toggleRightPanel: (panel: PdfEditorRightPanel) => void;
    openDialog: (request: PdfEditorDialogRequest) => void;
    notify: (message: string, tone?: PdfEditorNoticeTone) => void;
    features: PdfEditorResolvedFeatures;
    permissions: DocumentPermissions;
    annotationAuthor: string;
    selectionActions: PdfEditorSelectionAction[];
    formDesignMode: boolean;
    setFormDesignMode: React.Dispatch<React.SetStateAction<boolean>>;
    /** Replaces the open document with new PDF bytes (page operations, flattening). */
    replaceDocument: (buffer: ArrayBuffer, fileName?: string) => void;
    /** Downloads the current document, including pending edits. */
    downloadDocument: (fileName?: string) => Promise<void>;
    /** Returns the current document bytes, including pending edits. */
    getDocumentBuffer: () => Promise<ArrayBuffer>;
    scrollToPage: (
        pageNumber: number,
        options?: {
            smooth?: boolean;
        },
    ) => void;
    scrollToAnnotation: (annotation: PdfAnnotationObject) => void;
    onCapture?: (event: CaptureAreaEvent) => void;
    onSelectionAction?: (
        actionId: string,
        payload: PdfEditorSelectionPayload,
    ) => void;
    signatureFontsStylesheetUrl: string | null;
}
