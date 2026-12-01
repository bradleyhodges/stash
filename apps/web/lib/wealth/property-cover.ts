import type { FileMetadata } from "@repo/design-system/hooks/use-file-upload";

export const PROPERTY_PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const PROPERTY_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Describe the first file validation error without reading the image. */
export const propertyPhotoError = (
    file: Pick<File | FileMetadata, "size" | "type">,
): string | null => {
    if (!PROPERTY_PHOTO_TYPES.includes(file.type))
        return "Choose a JPEG, PNG or WebP photo.";
    if (!Number.isSafeInteger(file.size) || file.size <= 0)
        return "This photo is empty. Choose another file.";
    if (file.size > PROPERTY_PHOTO_MAX_BYTES)
        return "Choose a photo smaller than 4 MB.";

    return null;
};
