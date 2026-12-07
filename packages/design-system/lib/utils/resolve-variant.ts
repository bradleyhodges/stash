/**
 * Resolves a configured variant, falling back when the input is unknown.
 *
 * This prevents `TypeError: Cannot read properties of undefined`
 * when a component receives an invalid variant value at runtime
 * (e.g. from untyped JS consumers, server data, or stale props).
 *
 * @param variants - The configured values for one variant dimension.
 * @param key - The runtime value of the variant prop.
 * @param fallback - A key guaranteed to exist in the configuration.
 *
 * @returns The matched configuration entry, or the default entry.
 *
 * @example
 * ```ts
 * const config = resolveVariant(
 *     KUMO_BUTTON_VARIANTS.variant,
 *     variant,
 *     KUMO_BUTTON_DEFAULT_VARIANTS.variant,
 * );
 * // config.classes is always safe to access
 * ```
 */
export const resolveVariant = <T extends Record<string, unknown>>(
    variants: T,
    key: string,
    fallback: keyof T & string,
): T[keyof T] => {
    // Only entries declared on this map are valid variant definitions
    if (Object.hasOwn(variants, key)) {
        const config = variants[key as keyof T];
        if (config !== undefined) return config;
    }

    if (process.env.NODE_ENV !== "production") {
        console.warn(
            `[kumo] Unknown variant "${key}". Expected one of: ${Object.keys(variants).join(", ")}. Falling back to "${fallback}".`,
        );
    }

    return variants[fallback];
};
