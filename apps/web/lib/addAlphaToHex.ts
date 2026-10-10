export function addAlphaToHex(hex: string, alpha: number) {
    // Ensure alpha is between 0 and 1
    const boundAlpha = Math.max(0, Math.min(1, alpha));

    // Convert alpha to a 0-255 range, then to a hex string
    const hexAlpha = Math.round(boundAlpha * 255)
        .toString(16)
        .toUpperCase()
        .padStart(2, "0"); // Ensures it is always 2 digits (e.g., "05" instead of "5")

    return `${hex}${hexAlpha}`;
}
