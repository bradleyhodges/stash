import type { ReactElement } from "react";
import type { Thing, WithContext } from "schema-dts";

export type { BlogPosting, Thing, WithContext } from "schema-dts";

interface JsonLdProps {
    code: WithContext<Thing>;
}

export const JsonLd = ({ code }: JsonLdProps): ReactElement => (
    <script type="application/ld+json">{serializeJsonLd(code)}</script>
);

/**
 * Serialises JSON-LD for an inline script without literal HTML delimiters.
 *
 * @param code - The schema.org data to embed in the document.
 *
 * @returns JSON with script-sensitive characters escaped.
 */
const serializeJsonLd = (code: WithContext<Thing>): string =>
    JSON.stringify(code)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
