import type { ReactElement } from "react";
import type { Thing, WithContext } from "schema-dts";

interface JsonLdProps {
    code: WithContext<Thing>;
}

const serializeJsonLd = (code: WithContext<Thing>) =>
    JSON.stringify(code)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");

export const JsonLd = ({ code }: JsonLdProps): ReactElement => (
    <script type="application/ld+json">{serializeJsonLd(code)}</script>
);

export type { BlogPosting, Thing, WithContext } from "schema-dts";
