const mebibyte = 1024 ** 2;

export const MAX_PDF_IMPORT_BYTES = 50 * mebibyte;
export const MAX_DOCX_IMPORT_BYTES = 50 * mebibyte;
export const MAX_DOCX_IMAGE_BYTES = 10 * mebibyte;
export const MAX_PDF_ATTACHMENT_BYTES = 25 * mebibyte;
export const MAX_ANNOTATION_IMPORT_BYTES = 16 * mebibyte;
export const MAX_FORM_VALUES_IMPORT_BYTES = mebibyte;

/** Describe the byte limit alongside the affected document type. */
export const documentSizeMessage = (
    document: string,
    maximumBytes: number,
): string => `${document} must be ${maximumBytes / mebibyte} MiB or smaller.`;
