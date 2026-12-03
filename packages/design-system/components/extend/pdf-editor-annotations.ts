import {
    type PdfAnnotationObject,
    PdfAnnotationSubtype,
} from "@embedpdf/models";
import type { AnnotationTransferItem } from "@embedpdf/plugin-annotation/react";

const ANNOTATION_EXPORT_FORMAT = "extend-ui/pdf-editor-annotations";
const ANNOTATION_EXPORT_VERSION = 1;
const MAX_ANNOTATIONS = 5_000;
const MAX_ANNOTATION_DEPTH = 16;
const MAX_ANNOTATION_VALUES = 100_000;
const MAX_ANNOTATION_STRING_LENGTH = 100_000;
const MAX_ENCODED_CONTEXT_LENGTH = 8 * 1024 ** 2;

export function arrayBufferToBase64(buffer: ArrayBuffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    }

    return btoa(binary);
}

export function base64ToArrayBuffer(value: string) {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }

    return bytes.buffer;
}

export interface SerializedAnnotationItem {
    annotation: PdfAnnotationObject;
    ctx?: {
        data: string;
        mimeType?: string;
    };
}

export function serializeAnnotationItems(items: AnnotationTransferItem[]) {
    return {
        format: ANNOTATION_EXPORT_FORMAT,
        version: ANNOTATION_EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        annotations: items.map((item): SerializedAnnotationItem => {
            const context = item.ctx as
                | {
                      data?: ArrayBuffer;
                      mimeType?: string;
                  }
                | undefined;

            return {
                annotation: item.annotation,
                ...(context?.data instanceof ArrayBuffer
                    ? {
                          ctx: {
                              data: arrayBufferToBase64(context.data),
                              mimeType: context.mimeType,
                          },
                      }
                    : {}),
            };
        }),
    };
}

/** Recognize a keyed object rather than an array of annotation values. */
const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/** Validate the common annotation fields and bound the subtype-specific optional data. */
const validAnnotation = (
    annotation: unknown,
    pageCount: number | undefined,
): annotation is PdfAnnotationObject => {
    if (
        !isRecord(annotation) ||
        typeof annotation.id !== "string" ||
        !annotation.id ||
        annotation.id.length > 128 ||
        typeof annotation.pageIndex !== "number" ||
        !Number.isSafeInteger(annotation.pageIndex) ||
        annotation.pageIndex < 0 ||
        (pageCount !== undefined && annotation.pageIndex >= pageCount) ||
        typeof annotation.type !== "number" ||
        !Number.isInteger(annotation.type) ||
        annotation.type <= PdfAnnotationSubtype.UNKNOWN ||
        annotation.type > PdfAnnotationSubtype.REDACT
    )
        return false;

    let remainingValues = MAX_ANNOTATION_VALUES;

    /** Stop before passing deeply nested or unusually large records to the engine. */
    const isBounded = (value: unknown, depth: number): boolean => {
        remainingValues -= 1;
        if (remainingValues < 0 || depth > MAX_ANNOTATION_DEPTH) return false;
        if (typeof value === "number") return Number.isFinite(value);
        if (typeof value === "string")
            return value.length <= MAX_ANNOTATION_STRING_LENGTH;
        if (Array.isArray(value))
            return value.every((item) => isBounded(item, depth + 1));
        if (isRecord(value))
            return Object.entries(value).every(
                ([key, item]) =>
                    key !== "__proto__" &&
                    key !== "constructor" &&
                    key !== "prototype" &&
                    key.length <= 128 &&
                    isBounded(item, depth + 1),
            );

        return (
            value === undefined || value === null || typeof value === "boolean"
        );
    };

    return isBounded(annotation, 0);
};

/** Validate and decode current or legacy annotation exports before handing them to the engine. */
export const deserializeAnnotationItems = (
    payload: unknown,
    pageCount?: number,
): AnnotationTransferItem[] => {
    const envelope = isRecord(payload) ? payload : undefined;
    if (
        (envelope?.format !== undefined &&
            envelope.format !== ANNOTATION_EXPORT_FORMAT) ||
        (envelope?.version !== undefined &&
            envelope.version !== ANNOTATION_EXPORT_VERSION)
    )
        throw new Error("Unrecognized annotation export.");

    const list = Array.isArray(payload) ? payload : envelope?.annotations;
    if (!Array.isArray(list) || list.length > MAX_ANNOTATIONS)
        throw new Error("Unrecognized annotation export.");

    let contextLength = 0;

    return list.map((entry) => {
        if (!isRecord(entry) || !validAnnotation(entry.annotation, pageCount))
            throw new Error("Unrecognized annotation export.");
        if (entry.ctx === undefined) return { annotation: entry.annotation };
        if (!isRecord(entry.ctx))
            throw new Error("Unrecognized annotation export.");

        const { data, mimeType } = entry.ctx;
        if (
            typeof data !== "string" ||
            (mimeType !== undefined &&
                (typeof mimeType !== "string" ||
                    mimeType.length > 128 ||
                    !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu.test(
                        mimeType,
                    )))
        )
            throw new Error("Unrecognized annotation export.");

        // Bound the encoded total before allocating any additional decoded buffers.
        contextLength += data.length;
        if (contextLength > MAX_ENCODED_CONTEXT_LENGTH)
            throw new Error(
                "Annotation export contains too much embedded data.",
            );

        return {
            annotation: entry.annotation,
            ...(data
                ? {
                      ctx: {
                          data: base64ToArrayBuffer(data),
                          mimeType,
                      } as AnnotationTransferItem["ctx"],
                  }
                : {}),
        };
    });
};
