export const rotateHexForDarkMode = (hex: string, factor = 0.3) => {
    // Remove '#' if present
    let cleanHex = hex.replace("#", "");

    // Expand shorthand hex (e.g. "03F" -> "0033FF")
    if (cleanHex.length === 3) {
        cleanHex = cleanHex
            .split("")
            .map((char) => char + char)
            .join("");
    }

    const num = parseInt(cleanHex, 16);
    let r = (num >> 16) & 255;
    let g = (num >> 8) & 255;
    let b = num & 255;

    // Convert RGB to HSL
    r /= 255;
    g /= 255;
    b /= 255;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h: number | undefined,
        s: number | undefined,
        l = (max + min) / 2;

    if (max === min) {
        h = s = 0; // Achromatic
    } else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r:
                h = (g - b) / d + (g < b ? 6 : 0);
                break;
            case g:
                h = (b - r) / d + 2;
                break;
            case b:
                h = (r - g) / d + 4;
                break;
        }
        h = h ? h / 6 : 0;
    }

    // Adjust lightness for dark mode (invert or clamp low)
    // Example logic: target a low lightness value while keeping hue/saturation
    l = Math.max(0.1, 1 - l * factor);

    // Convert HSL back to RGB
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;

    const hue2rgb = (t: number) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;

        return p;
    };

    r = hue2rgb(h + 1 / 3);
    g = hue2rgb(h);
    b = hue2rgb(h - 1 / 3);

    const toHex = (x: number) => {
        const hexVal = Math.round(x * 255).toString(16);

        return hexVal.length === 1 ? `0${hexVal}` : hexVal;
    };

    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};
