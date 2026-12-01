export type SchemaBuilderScalarType =
    | "string"
    | "number"
    | "integer"
    | "boolean"
    | "null";

export type SchemaBuilderFieldType =
    | SchemaBuilderScalarType
    | "object"
    | "array"
    | "enum";

export type SchemaBuilderArrayScalarType = Exclude<
    SchemaBuilderScalarType,
    "null"
>;

export type SchemaBuilderArrayItemType =
    | SchemaBuilderArrayScalarType
    | "object"
    | "enum";

export interface SchemaBuilderEnumValue {
    id: string;
    value: string;
    description: string;
}

export interface SchemaBuilderProperty {
    id: string;
    key: string;
    type: SchemaBuilderFieldType;
    description: string;
    enumValues?: SchemaBuilderEnumValue[];
    properties?: SchemaBuilderProperty[];
    items?: {
        type: SchemaBuilderArrayItemType;
        properties?: SchemaBuilderProperty[];
        enumValues?: SchemaBuilderEnumValue[];
    };
}

export interface SchemaBuilderSchema {
    properties: SchemaBuilderProperty[];
}

export interface SerializedSchemaProperty {
    type: string;
    description?: string;
    enum?: string[];
    enumDescriptions?: Record<string, string>;
    properties?: Record<string, SerializedSchemaProperty>;
    items?: SerializedSchemaProperty;
}

export interface SerializedSchema {
    type: "object";
    properties: Record<string, SerializedSchemaProperty>;
}

export const SAMPLE_SCHEMA: SchemaBuilderSchema = {
    properties: [
        {
            id: "statement-period",
            key: "statement_period",
            type: "string",
            description: "Date range covered by the bank statement.",
        },
        {
            id: "account-type",
            key: "account_type",
            type: "enum",
            description: "Account product shown on the statement.",
            enumValues: [
                {
                    id: "account-type-checking",
                    value: "checking",
                    description: "Standard checking account.",
                },
                {
                    id: "account-type-savings",
                    value: "savings",
                    description: "Savings or money market account.",
                },
            ],
        },
        {
            id: "account-holder",
            key: "account_holder",
            type: "object",
            description: "Person or business that owns the account.",
            properties: [
                {
                    id: "holder-name",
                    key: "name",
                    type: "string",
                    description: "Full account holder name.",
                },
                {
                    id: "holder-address",
                    key: "address",
                    type: "object",
                    description: "Mailing address for the account holder.",
                    properties: [
                        {
                            id: "holder-address-line-1",
                            key: "line_1",
                            type: "string",
                            description: "Street address line.",
                        },
                        {
                            id: "holder-address-city",
                            key: "city",
                            type: "string",
                            description: "City from the mailing address.",
                        },
                    ],
                },
            ],
        },
        {
            id: "transactions",
            key: "transactions",
            type: "array",
            description: "Posted account activity during the statement period.",
            items: {
                type: "object",
                properties: [
                    {
                        id: "transaction-date",
                        key: "date",
                        type: "string",
                        description: "Posting date for the transaction.",
                    },
                    {
                        id: "transaction-description",
                        key: "description",
                        type: "string",
                        description: "Statement transaction description.",
                    },
                    {
                        id: "transaction-amount",
                        key: "amount",
                        type: "number",
                        description: "Signed transaction amount.",
                    },
                ],
            },
        },
    ],
};

export function serializeProperty(
    property: SchemaBuilderProperty,
): SerializedSchemaProperty {
    const description = property.description.trim();
    const base = description ? { description } : {};
    if (property.type === "enum") {
        const enumValues = property.enumValues ?? [];

        return {
            type: "string",
            ...base,
            enum: enumValues.map((option) => option.value),
            enumDescriptions: Object.fromEntries(
                enumValues
                    .filter((option) => option.description.trim())
                    .map((option) => [option.value, option.description]),
            ),
        };
    }
    if (property.type === "object") {
        return {
            type: "object",
            ...base,
            properties: serializeProperties(property.properties ?? []),
        };
    }
    if (property.type === "array") {
        const items = property.items ?? { type: "string" as const };

        return {
            type: "array",
            ...base,
            items:
                items.type === "object"
                    ? {
                          type: "object",
                          properties: serializeProperties(
                              items.properties ?? [],
                          ),
                      }
                    : items.type === "enum"
                      ? {
                            type: "string",
                            enum: (items.enumValues ?? []).map(
                                (option) => option.value,
                            ),
                            enumDescriptions: Object.fromEntries(
                                (items.enumValues ?? [])
                                    .filter((option) =>
                                        option.description.trim(),
                                    )
                                    .map((option) => [
                                        option.value,
                                        option.description,
                                    ]),
                            ),
                        }
                      : { type: items.type },
        };
    }

    return {
        type: property.type,
        ...base,
    };
}

/** Serialize only named sibling properties with unique normalized keys. */
export const serializeProperties = (
    properties: SchemaBuilderProperty[],
): Record<string, SerializedSchemaProperty> => {
    const keys = new Set<string>();
    const duplicates = new Set<string>();
    const named = properties.map((property) => ({
        property,
        key: property.key.trim(),
    }));
    for (const { key } of named) {
        if (!key) throw new Error("Enter a name for every property.");
        if (keys.has(key)) duplicates.add(key);
        keys.add(key);
    }
    if (duplicates.size)
        throw new Error(
            `Property names must be unique within each object. Duplicates: ${[...duplicates].join(", ")}.`,
        );

    return Object.fromEntries(
        named.map(({ key, property }) => [key, serializeProperty(property)]),
    );
};

export function serializeSchema(schema: SchemaBuilderSchema): SerializedSchema {
    return {
        type: "object",
        properties: serializeProperties(schema.properties),
    };
}
