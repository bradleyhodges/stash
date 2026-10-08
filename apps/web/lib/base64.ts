/* eslint-disable no-control-regex */

export type ParsedDataUrl = {
    mime: string;
    base64: string;
};

export function isDataUrl(input: string): boolean {
    return input.startsWith("data:");
}

export function parseDataUrl(input: string): ParsedDataUrl {
    // Example: data:image/png;base64,iVBORw0KGgo...
    const match = input.match(/^data:([^;]+);base64,(.*)$/s);
    if (!match)
        throw new Error(
            "Invalid data URL (expected data:<mime>;base64,<data>)",
        );
    return { mime: match[1], base64: match[2] };
}

export function base64ToBytes(b64: string): Uint8Array {
    // Node path
    if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
        return new Uint8Array(Buffer.from(b64, "base64"));
    }

    // Browser path
    const binStr = atob(b64);
    const len = binStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
    return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
    // Node path
    if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
        return Buffer.from(bytes).toString("base64");
    }

    // Browser path (chunked to avoid call stack / arg limits)
    const chunkSize = 0x8000;
    let bin = "";
    for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.subarray(i, i + chunkSize);
        bin += String.fromCharCode(...chunk);
    }
    return btoa(bin);
}
