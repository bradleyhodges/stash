"use client";
import type { Rect, Size } from "@embedpdf/models";

import type { PdfEditorNormalizedRect } from "./pdf-editor-model";

export function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

export function ensurePdfExtension(fileName: string) {
    return fileName.toLowerCase().endsWith(".pdf")
        ? fileName
        : `${fileName}.pdf`;
}

export function getPdfFileName(fileName: string | undefined, src?: string) {
    if (fileName?.trim()) return ensurePdfExtension(fileName.trim());
    if (src && !src.startsWith("blob:") && !src.startsWith("data:")) {
        const pathname = src.split(/[?#]/)[0] ?? "";
        const rawName = pathname.split("/").pop() || "";
        if (rawName) {
            try {
                return ensurePdfExtension(decodeURIComponent(rawName));
            } catch {
                return ensurePdfExtension(rawName);
            }
        }
    }

    return "document.pdf";
}

export function withFileNameSuffix(fileName: string, suffix: string) {
    return ensurePdfExtension(fileName.replace(/\.pdf$/i, "") + suffix);
}

export function downloadBlob(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = "noopener";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadArrayBuffer(
    buffer: ArrayBuffer | Uint8Array,
    fileName: string,
    type = "application/pdf",
) {
    const bytes =
        buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const copy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copy).set(bytes);
    downloadBlob(new Blob([copy], { type }), fileName);
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
    const copy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copy).set(bytes);

    return copy;
}

export function readFileAsArrayBuffer(file: Blob) {
    return file.arrayBuffer();
}

export function formatBytes(bytes: number | undefined) {
    if (bytes === undefined || Number.isNaN(bytes)) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateTime(date: Date | undefined | null) {
    if (!date) return "—";
    const value = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(value.getTime())) return "—";

    return value.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

export function formatRelativeDate(date: Date | undefined | null) {
    if (!date) return "";
    const value = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(value.getTime())) return "";
    const diff = Date.now() - value.getTime();
    const minutes = Math.round(diff / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    return value.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
    });
}

export function toNormalizedRect(
    rect: Rect,
    pageSize: Size,
): PdfEditorNormalizedRect {
    const width = pageSize.width || 1;
    const height = pageSize.height || 1;

    return {
        top: (rect.origin.y / height) * 100,
        left: (rect.origin.x / width) * 100,
        width: (rect.size.width / width) * 100,
        height: (rect.size.height / height) * 100,
    };
}

export function isTypingTarget(target: EventTarget | null) {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;

    return Boolean(
        target.closest(
            "input, textarea, select, [contenteditable='true'], [contenteditable='']",
        ),
    );
}

export function isMacPlatform() {
    if (typeof navigator === "undefined") return false;

    return /mac|iphone|ipad|ipod/i.test(navigator.platform);
}

export function formatShortcut(shortcut: string) {
    const mac = isMacPlatform();

    return shortcut
        .replace(/mod/gi, mac ? "⌘" : "Ctrl")
        .replace(/shift/gi, mac ? "⇧" : "Shift")
        .replace(/alt/gi, mac ? "⌥" : "Alt");
}

export function uniqueName(base: string, existing: Iterable<string>) {
    const taken = new Set(existing);
    if (!taken.has(base)) return base;
    let index = 2;
    while (taken.has(`${base} ${index}`)) index += 1;

    return `${base} ${index}`;
}

export function noop() {}
