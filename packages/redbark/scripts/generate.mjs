import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const spec = JSON.parse(
    await readFile(new URL("spec/openapi.json", root), "utf8"),
);
const GENERATED_BANNER =
    "// Generated from spec/openapi.json. Run pnpm generate; do not edit.\n";
const quote = JSON.stringify;
const comment = (text) =>
    text ? `/** ${text.replaceAll("*/", "* /")} */\n` : "";
const SUPPORTED_SCHEMA_KEYWORDS = new Set([
    "$ref",
    "type",
    "properties",
    "required",
    "additionalProperties",
    "items",
    "enum",
    "anyOf",
    "oneOf",
    "allOf",
    "description",
    "example",
    "examples",
    "format",
    "minimum",
    "maximum",
    "minLength",
    "maxLength",
    "minItems",
    "maxItems",
    "pattern",
    "default",
    "title",
    "nullable",
    "readOnly",
    "writeOnly",
    "deprecated",
]);

/**
 * Translate the supported OpenAPI schema keywords to a TypeScript type expression.
 *
 * @param {object | boolean} schema - A component or nested schema from the API contract.
 *
 * @returns {string} The generated type expression.
 *
 * @throws {Error} If the published schema uses an unsupported keyword or type.
 */
const type = (schema) => {
    if (schema === true) return "unknown";
    if (schema === false) return "never";
    for (const key of Object.keys(schema)) {
        if (!SUPPORTED_SCHEMA_KEYWORDS.has(key))
            throw new Error(`Unsupported schema keyword: ${key}`);
    }

    if (schema.nullable)
        return `(${type({ ...schema, nullable: false })}) | null`;

    // Keep local references symbolic so recursive schemas remain finite
    if (schema.$ref) {
        const name = schema.$ref.replace("#/components/schemas/", "");
        if (!Object.hasOwn(spec.components.schemas, name))
            throw new Error(`Unknown reference ${schema.$ref}`);

        return `Schemas[${quote(name)}]`;
    }

    // Preserve composition and multiplicity before handling individual type names
    if (schema.enum) return schema.enum.map(quote).join(" | ");
    for (const [key, separator] of [
        ["anyOf", " | "],
        ["oneOf", " | "],
        ["allOf", " & "],
    ]) {
        if (schema[key])
            return schema[key].map((part) => `(${type(part)})`).join(separator);
    }
    if (Array.isArray(schema.type))
        return schema.type
            .map((value) => type({ ...schema, type: value }))
            .join(" | ");
    switch (schema.type) {
        case "null":
            return "null";
        case "string":
            return "string";
        case "boolean":
            return "boolean";
        case "integer":
        case "number":
            return "number";
        case "array":
            // Preserve grouping for union items and let Biome remove redundant parentheses
            return `(${type(schema.items ?? {})})[]`;
        case "object": {
            const fields = Object.entries(schema.properties ?? {}).map(
                ([key, value]) =>
                    // Indexing the short required lists was slower across the checked-in spec.
                    // react-doctor-disable-next-line js-set-map-lookups
                    `${comment(value.description)}${quote(key)}${schema.required?.includes(key) ? "" : "?"}: ${type(value)};`,
            );
            const extra = schema.additionalProperties;
            if (extra) {
                const valueType = extra === true ? "unknown" : type(extra);
                if (!fields.length) return `Record<string, ${valueType}>`;
                fields.push(`[key: string]: ${valueType};`);
            }

            return fields.length
                ? `{\n${fields.join("\n")}\n}`
                : extra === false
                  ? "Record<string, never>"
                  : "Record<string, unknown>";
        }
        case undefined:
            return "unknown";
        default:
            throw new Error(`Unsupported type ${schema.type}`);
    }
};

let types = `${GENERATED_BANNER}export interface Schemas {\n`;
for (const [name, schema] of Object.entries(spec.components.schemas))
    types += `${comment(schema.description)}${quote(name)}: ${type(schema)};\n`;
types += "}\n";
for (const name of Object.keys(spec.components.schemas))
    types += `export type ${name === "Error" ? "RedbarkErrorBody" : name} = Schemas[${quote(name)}];\n`;
types += "export interface Operations {\n";
const definitions = {};
const methods = [];
const reference = [
    "# Redbark v2 operations",
    "",
    `Generated from the ${spec.info.version} contract. All methods accept an input object and optional request options.`,
    "",
    "| Method | HTTP | Path | Scope |",
    "| --- | --- | --- | --- |",
];
for (const [path, pathItem] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(pathItem)) {
        if (!["get", "post", "patch", "delete"].includes(method))
            throw new Error(`Unsupported method ${method}`);
        const id = operation.operationId;
        if (!id || definitions[id])
            throw new Error(`Missing or duplicate operation ID ${id}`);
        const parameters = [...(operation.parameters ?? [])];
        const fields = [];
        for (const location of ["path", "query"]) {
            const params = parameters.filter((p) => p.in === location);
            if (params.length)
                fields.push(
                    `${location}${params.some((p) => p.required) ? "" : "?"}: { ${params.map((p) => `${comment(p.description)}${quote(p.name)}${p.required ? "" : "?"}: ${type(p.schema)};`).join("\n")} };`,
                );
        }
        const body = operation.requestBody;
        if (body)
            fields.push(
                `body${body.required ? "" : "?"}: ${type(body.content["application/json"].schema)};`,
            );
        const successResponses = Object.entries(operation.responses).filter(
            ([status]) => /^2\d\d$/.test(status),
        );
        const firstSuccess = successResponses[0];
        if (!firstSuccess) throw new Error(`No success response for ${id}`);

        const responses = successResponses.map(([, response]) =>
            type(response.content?.["application/json"]?.schema ?? {}),
        );
        types += `${comment(operation.description)}${quote(id)}: { input: ${fields.length ? `{ ${fields.join("\n")} }` : "Record<string, never>"}; output: ${responses.join(" | ")}; };\n`;
        const responseSchema =
            firstSuccess[1].content?.["application/json"]?.schema;
        const resolved = responseSchema?.$ref
            ? spec.components.schemas[responseSchema.$ref.split("/").at(-1)]
            : responseSchema;
        definitions[id] = {
            method: method.toUpperCase(),
            path,
            scope: operation["x-redbark-scope"],
            tier: operation["x-redbark-tier"],
            parameters: parameters.map(
                ({ name, in: location, required, schema }) => ({
                    name,
                    location,
                    required: !!required,
                    schema: JSON.parse(
                        JSON.stringify(schema, (key, value) =>
                            ["description", "example", "examples"].includes(key)
                                ? undefined
                                : value,
                        ),
                    ),
                }),
            ),
            bodyRequired: !!body?.required,
            list:
                method === "get" &&
                resolved?.properties?.object?.enum?.includes("list") === true,
        };
        const name = id.replace(/_([a-z])/g, (_, letter) =>
            letter.toUpperCase(),
        );
        methods.push(
            `${comment(`${operation.summary}. ${operation.description ?? ""}`)}${name}(...args: RequestArgs<${quote(id)}>) { return this.request(${quote(id)}, ...args); }`,
        );
        reference.push(
            `| \`${name}\` | ${method.toUpperCase()} | \`${path}\` | ${operation["x-redbark-scope"] ?? "Any authenticated key"} |`,
        );
    }
}
types += `}\nexport type OperationId = keyof Operations;\nexport type Input<K extends OperationId> = Operations[K]["input"];\nexport type Output<K extends OperationId> = Operations[K]["output"];\n`;
const endpoints = `${GENERATED_BANNER}export const API_VERSION = ${quote(spec.info.version)};\nexport const endpoints = ${JSON.stringify(definitions, null, 4)} as const;\n`;
const client = `${GENERATED_BANNER}import { RedbarkTransport, type RequestArgs } from "./transport.ts";\n/** Full Redbark v2 API. Credentials are supplied explicitly and never read at import time. */\nexport class RedbarkClient extends RedbarkTransport {\n${methods.join("\n")}\n}\n`;
for (const [name, content] of [
    ["types.ts", types],
    ["endpoints.ts", endpoints],
    ["client.ts", client],
    ["API.md", `${reference.join("\n")}\n`],
]) {
    // Formatting belongs to the generator, so checks also detect hand-edited outputs.
    const { spawnSync } = await import("node:child_process");
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    const biome = require.resolve("@biomejs/biome/bin/biome");
    const result = spawnSync(
        process.execPath,
        [
            biome,
            "format",
            "--stdin-file-path",
            name,
            "--config-path",
            "../../biome.json",
        ],
        {
            cwd: new URL("../", import.meta.url),
            input: content,
            encoding: "utf8",
        },
    );
    if (result.status !== 0) throw new Error(result.stderr);
    const formatted = name.endsWith(".md") ? content : result.stdout;
    const target = new URL(name, root);
    if (process.argv.includes("--check")) {
        if (
            (await readFile(target, "utf8")).replaceAll("\r\n", "\n") !==
            formatted.replaceAll("\r\n", "\n")
        )
            throw new Error(`${name} is stale; run pnpm generate`);
    } else await writeFile(target, formatted);
}
console.log(
    `Verified ${Object.keys(spec.components.schemas).length} schemas and ${Object.keys(definitions).length} operations (${spec.info.version}).`,
);
