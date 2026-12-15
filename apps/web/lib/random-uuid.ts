/**
 * Creates a UUIDv4 for request keys and editable rows, including on HTTP origins
 * where browsers expose random bytes but omit the native UUID method.
 */
export const randomUUID = (): string => {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();

    // Reserve the UUIDv4 version and variant bits and keep the other 122 bits random
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    // Preserve leading zeros in each byte for the canonical 8-4-4-4-12 format
    const hex = Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, "0"),
    ).join("");

    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
