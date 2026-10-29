import type { PdfAnnotationObject } from "@embedpdf/models";
import type { AnnotationTransferItem } from "@embedpdf/plugin-annotation/react";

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
        format: "extend-ui/pdf-editor-annotations",
        version: 1,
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

export function deserializeAnnotationItems(
    payload: unknown,
): AnnotationTransferItem[] {
    const list = Array.isArray(payload)
        ? payload
        : payload &&
            typeof payload === "object" &&
            Array.isArray(
                (
                    payload as {
                        annotations?: unknown;
                    }
                ).annotations,
            )
          ? (
                payload as {
                    annotations: unknown[];
                }
            ).annotations
          : null;
    if (!list) throw new Error("Unrecognized annotation export.");

    return list.map((entry) => {
        const item = entry as SerializedAnnotationItem;
        if (!item || typeof item !== "object" || !item.annotation) {
            throw new Error("Unrecognized annotation export.");
        }

        return {
            annotation: item.annotation,
            ...(item.ctx?.data
                ? {
                      ctx: {
                          data: base64ToArrayBuffer(item.ctx.data),
                          mimeType: item.ctx.mimeType,
                      } as AnnotationTransferItem["ctx"],
                  }
                : {}),
        };
    });
}
