import type { FileMetadata } from "@repo/design-system/hooks/use-file-upload";

export const PROPERTY_PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const PROPERTY_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function propertyPhotoError(
    file: Pick<File | FileMetadata, "size" | "type">,
) {
    if (!PROPERTY_PHOTO_TYPES.includes(file.type))
        return "Choose a JPEG, PNG or WebP photo.";
    if (!file.size) return "This photo is empty. Choose another file.";
    if (file.size > PROPERTY_PHOTO_MAX_BYTES)
        return "Choose a photo smaller than 4 MB.";

    return null;
}
