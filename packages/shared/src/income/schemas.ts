import { z } from "zod/v4";
import { ulidSchema } from "../records/identifiers";
import { recordHrefSchema, recordLinkSchema } from "../records/schemas";
import type { IncomeCommand, IncomeReceipts, IncomeState } from "./types";

const DAY_MS = 86_400_000;
const MAX_RECEIPT_RANGE_DAYS = 366;

const PRO_RATA_FIELDS = [
    "proRataCasualHours",
    "proRataCasualUnit",
    "proRataCasualPeriod",
] as const;

const EMPLOYMENT_PLAN_FIELD_GROUPS = [
    PRO_RATA_FIELDS,
    ["salarySacrificeAmount", "salarySacrificeFrequency"],
] as const;

const id = ulidSchema;

const name = z.string().trim().min(1).max(160);

const date = z.iso.date();

const currency = z.string().regex(/^[A-Z]{3}$/);

const amount = z
    .number()
    .finite()
    .nonnegative()
    .max(1_000_000_000_000)
    .refine(
        (value) =>
            Math.abs(value * 100 - Math.round(value * 100)) <=
            Math.max(1e-7, Number.EPSILON * value * 100),
        "Use at most two decimal places",
    );

const percent = z.number().finite().min(0).max(100);

const nullableAmount = amount.nullable();

export const employerInputSchema = z.strictObject({
    id: id.optional(),
    legalName: name,
    abn: z
        .string()
        .regex(/^\d{11}$/)
        .nullable(),
    domain: z
        .string()
        .trim()
        .max(253)
        .regex(
            /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/,
        )
        .nullable(),
});

const employmentFields = {
    type: z.enum([
        "full",
        "casual",
        "part",
        "contractor",
        "subcontractor",
        "temp",
        "intern",
        "self_employed",
        "other",
    ]),
    status: z.enum([
        "employed",
        "waiting_start",
        "resigned",
        "terminated",
        "long_leave",
        "other",
    ]),
    startDate: date,
    resignDate: date.nullable(),
    endDate: date.nullable(),
    annualSalary: nullableAmount,
    netPay: nullableAmount,
    nextPayDate: date.nullable().optional(),
    currency,
    payFrequency: z.enum(["m", "x2m", "2m", "w", "2w", "4w"]),
    payDayOfWeek: z.number().int().min(0).max(6).nullable(),
    payDayOfMonth: z.number().int().min(1).max(31).nullable(),
    secondPayDayOfMonth: z.number().int().min(1).max(31).nullable(),
    annualBonusAmount: nullableAmount,
    annualBonusPercent: percent.nullable(),
    bonusFrequency: z
        .enum(["annum", "month", "fortnight", "week", "day", "percent"])
        .nullable(),
    superPercent: percent.nullable(),
    claimTaxFreeThreshold: z.boolean(),
    linkedAccountId: id.nullable(),
    proRataCasualHours: z
        .number()
        .finite()
        .min(0)
        .max(558)
        .multipleOf(0.1)
        .nullable()
        .optional(),
    proRataCasualUnit: z.enum(["hour", "day"]).nullable().optional(),
    proRataCasualPeriod: z
        .enum(["week", "fortnight", "month"])
        .nullable()
        .optional(),
    salarySacrificeAmount: amount.positive().nullable().optional(),
    salarySacrificeFrequency: z
        .enum(["m", "x2m", "2m", "w", "2w", "4w"])
        .nullable()
        .optional(),
    voluntarySuperAmount: amount.positive().nullable().optional(),
};

/** Validates employment details, including complete payroll plan updates and clear operations. */
export const employmentInputSchema = z
    .strictObject({ ...employmentFields, employer: employerInputSchema })
    .superRefine((value, context) => {
        // Omission preserves a plan, while updates and clears must supply every field in the group
        for (const group of EMPLOYMENT_PLAN_FIELD_GROUPS) {
            if (!group.some((field) => value[field] !== undefined)) continue;

            for (const field of group)
                if (value[field] === undefined)
                    context.addIssue({
                        code: "custom",
                        path: [field],
                        message:
                            "Include all fields when updating or clearing this plan.",
                    });
        }

        // For an active pro-rata plan, require all three fields to have a value
        const proRata = PRO_RATA_FIELDS.map((field) => value[field]);
        if (proRata.some((entry) => entry != null)) {
            for (const field of PRO_RATA_FIELDS)
                if (value[field] == null)
                    context.addIssue({
                        code: "custom",
                        path: [field],
                        message:
                            "Enter the hours or days, unit, and period together.",
                    });
        }

        // Salary sacrifice must have both values or clear both together
        if (
            (value.salarySacrificeAmount != null) !==
            (value.salarySacrificeFrequency != null)
        )
            context.addIssue({
                code: "custom",
                path: [
                    value.salarySacrificeAmount == null
                        ? "salarySacrificeAmount"
                        : "salarySacrificeFrequency",
                ],
                message:
                    "Enter a salary sacrifice amount and frequency together.",
            });

        // Resignation and end dates cannot fall before employment starts
        for (const field of ["endDate", "resignDate"] as const)
            if (value[field] && value[field] < value.startDate)
                context.addIssue({
                    code: "custom",
                    path: [field],
                    message: "Date cannot precede employment start",
                });

        // Only twice-monthly pay uses a second day, and it must differ from the first
        if (
            value.payFrequency === "x2m"
                ? value.payDayOfMonth === null ||
                  value.secondPayDayOfMonth === null ||
                  value.secondPayDayOfMonth === value.payDayOfMonth
                : value.secondPayDayOfMonth !== null
        )
            context.addIssue({
                code: "custom",
                path: ["secondPayDayOfMonth"],
                message: "Use two distinct days for twice-monthly pay",
            });
    });

/** Validates a rental schedule and the earliest payment date eligible for tracking. */
export const rentalInputSchema = z
    .strictObject({
        name,
        propertyId: id,
        amount,
        currency,
        frequency: z.enum([
            "week",
            "fortnight",
            "month",
            "two-months",
            "quarter",
            "year",
        ]),
        startDate: date,
        endDate: date.nullable(),
        nextDue: date,
        linkedAccountId: id.nullable(),
        paymentProvider: z.enum(["bank", "stripe"]).optional(),
        paymentStartDate: date.optional(),
    })
    .superRefine((rental, context) => {
        // Payment tracking can start early, but it must cover the first recorded due date
        if (rental.paymentStartDate && rental.paymentStartDate > rental.nextDue)
            context.addIssue({
                code: "custom",
                path: ["paymentStartDate"],
                message:
                    "Include payments from on or before the first tracked due date",
            });

        // The lease period bounds both its end date and the next scheduled payment
        if (rental.endDate && rental.endDate < rental.startDate)
            context.addIssue({
                code: "custom",
                path: ["endDate"],
                message: "End cannot precede start",
            });
        if (
            rental.nextDue < rental.startDate ||
            (rental.endDate && rental.nextDue > rental.endDate)
        )
            context.addIssue({
                code: "custom",
                path: ["nextDue"],
                message: "Due date must be within the rental dates",
            });
    });

export const targetSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("employment"), id }),
    z.strictObject({ type: z.literal("rental"), id }),
    z.strictObject({ type: z.literal("transfer") }),
    z.strictObject({ type: z.literal("ignore") }),
]);

export const sourceSchema = z.discriminatedUnion("provider", [
    z.strictObject({
        provider: z.literal("bank"),
        connectionId: id,
        accountId: id,
        transactionId: id,
    }),
    z.strictObject({
        provider: z.literal("stripe"),
        connectionId: id,
        transactionId: id,
    }),
]);

const ruleTargetSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("employment"), id }),
    z.strictObject({ type: z.literal("rental"), id }),
    z.strictObject({ type: z.literal("transfer") }),
]);

const ruleFields = {
    name,
    provider: z.enum(["bank", "stripe"]),
    field: z.enum(["description", "customerId", "metadata"]),
    metadataKey: z.string().min(1).max(40).nullable(),
    match: z.enum(["exact", "contains"]),
    pattern: z.string().trim().min(1).max(200),
    connectionId: id.nullable(),
    accountId: id.nullable(),
    target: ruleTargetSchema,
    enabled: z.boolean(),
};

/** Applies provider and field restrictions to reusable receipt matching rules. */
export const ruleInputSchema = z
    .strictObject(ruleFields)
    .superRefine((rule, context) => {
        // A key is required for metadata matching and forbidden for the other rule fields
        if (
            (rule.field === "metadata" && !rule.metadataKey) ||
            (rule.field !== "metadata" && rule.metadataKey !== null)
        )
            context.addIssue({
                code: "custom",
                path: ["metadataKey"],
                message: "Provide a key only for metadata matching",
            });

        // Bank rules can use only the description field, while Stripe supports additional fields
        if (rule.provider === "bank" && rule.field !== "description")
            context.addIssue({
                code: "custom",
                path: ["field"],
                message: "Bank rules match descriptions",
            });

        // Treat customer IDs as exact identifiers to avoid matching another customer's receipt
        if (rule.field === "customerId" && rule.match !== "exact")
            context.addIssue({
                code: "custom",
                path: ["match"],
                message: "Customer IDs require an exact match",
            });
    });

const base = { requestId: z.uuid() };

export const incomeCommandSchema = z.discriminatedUnion("action", [
    z.strictObject({
        ...base,
        action: z.literal("employment.create"),
        employment: employmentInputSchema,
    }),
    z.strictObject({
        ...base,
        action: z.literal("employment.update"),
        id,
        employment: employmentInputSchema,
    }),
    z.strictObject({ ...base, action: z.literal("employment.archive"), id }),
    z.strictObject({
        ...base,
        action: z.literal("rental.create"),
        rental: rentalInputSchema,
    }),
    z.strictObject({
        ...base,
        action: z.literal("rental.update"),
        id,
        rental: rentalInputSchema,
    }),
    z.strictObject({ ...base, action: z.literal("rental.archive"), id }),
    z.strictObject({
        ...base,
        action: z.literal("rule.create"),
        rule: ruleInputSchema,
    }),
    z.strictObject({
        ...base,
        action: z.literal("rule.update"),
        id,
        rule: ruleInputSchema,
    }),
    z.strictObject({ ...base, action: z.literal("rule.archive"), id }),
    z.strictObject({
        ...base,
        action: z.literal("receipt.assign"),
        source: sourceSchema,
        target: targetSchema,
    }),
    z.strictObject({
        ...base,
        action: z.literal("receipt.clear"),
        source: sourceSchema,
    }),
    z.strictObject({
        ...base,
        action: z.literal("preference.weekStart"),
        startOfWeek: z.number().int().min(0).max(6),
    }),
]) satisfies z.ZodType<IncomeCommand>;

export const incomeStateQuerySchema = z.strictObject({
    view: z.literal("state").default("state"),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const incomeReceiptQuerySchema = z
    .strictObject({
        view: z.literal("receipts"),
        from: date,
        to: date,
        currency: currency.optional(),
        provider: z.enum(["bank", "stripe"]).default("bank"),
        mode: z.enum(["live", "test"]).default("live"),
        bankView: z.enum(["receipts", "debits"]).default("receipts"),
        page: z.coerce.number().int().min(1).max(100_000).default(1),
        limit: z.coerce.number().int().min(1).max(200).default(100),
    })
    .superRefine((query, context) => {
        if (query.provider === "bank" && query.mode !== "live")
            context.addIssue({
                code: "custom",
                path: ["mode"],
                message: "Test mode is only for Stripe",
            });

        // Limit receipt reads to an ordered range no longer than a leap year
        if (
            query.to < query.from ||
            (Date.parse(query.to) - Date.parse(query.from)) / DAY_MS >
                MAX_RECEIPT_RANGE_DAYS
        )
            context.addIssue({
                code: "custom",
                path: ["to"],
                message: "Choose a date range of at most 366 days",
            });
    });

const numeric = z.number().finite();
const pageSchema = z.object({
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    hasMore: z.boolean(),
});
const employerDtoSchema = z.object({
    id,
    href: recordHrefSchema.optional(),
    legalName: z.string(),
    abn: z.string().nullable(),
    domain: z.string().nullable(),
    shared: z.boolean(),
});
const employmentDtoSchema = z.object({
    ...employmentFields,
    id,
    href: recordHrefSchema.optional(),
    links: z
        .object({
            account: recordLinkSchema.nullable(),
            employer: recordLinkSchema.nullable(),
        })
        .optional(),
    employerId: id.nullable(),
    employerName: z.string().nullable(),
    employer: employerDtoSchema.nullable(),
});
const rentalDtoSchema = rentalInputSchema.safeExtend({
    id,
    href: recordHrefSchema.optional(),
    links: z
        .object({
            account: recordLinkSchema.nullable(),
            property: recordLinkSchema,
        })
        .optional(),
    propertyName: z.string(),
});
const accountDtoSchema = z.object({
    institutionName: z.string().nullable().optional(),
    institutionLogo: z.string().nullable().optional(),
    id,
    href: recordHrefSchema.optional(),
    connectionId: id,
    name: z.string(),
    currency: z.string(),
});
const propertyDtoSchema = z.object({
    id,
    href: recordHrefSchema.optional(),
    name: z.string(),
    currency,
});
const stripeDtoSchema = z.object({
    id,
    href: recordHrefSchema.optional(),
    remoteId: z.string().min(1).max(255),
    name: z.string(),
    livemode: z.boolean(),
    disabledAt: z.string().nullable(),
    lastSuccessAt: z.string().nullable(),
    lastErrorCode: z.string().nullable(),
    failureCount: z.number().int().nonnegative(),
    nextSyncAt: z.string(),
    syncing: z.boolean(),
});
export const incomeStateSchema = z.object({
    employments: z.array(employmentDtoSchema),
    employers: z.array(employerDtoSchema),
    rentals: z.array(rentalDtoSchema),
    rules: z.array(
        z.object({
            ...ruleFields,
            id,
            links: z
                .object({
                    account: recordLinkSchema.nullable(),
                    stripe: recordLinkSchema.nullable(),
                    stripeConnections: z.array(recordLinkSchema).optional(),
                    target: recordLinkSchema.nullable(),
                })
                .optional(),
        }),
    ),
    accounts: z.array(accountDtoSchema),
    properties: z.array(propertyDtoSchema),
    stripeConnections: z.array(stripeDtoSchema),
    preferences: z.object({
        startOfWeek: z.number().int().min(0).max(6),
        stripeAvailable: z.boolean(),
        stripeEnabled: z.boolean(),
        stripeHasKey: z.boolean(),
    }),
    references: z.object({
        employments: z.array(employmentDtoSchema),
        employers: z.array(employerDtoSchema),
        rentals: z.array(rentalDtoSchema),
        accounts: z.array(accountDtoSchema),
        properties: z.array(propertyDtoSchema),
        stripeConnections: z.array(stripeDtoSchema),
    }),
    pagination: z.record(
        z.enum([
            "employments",
            "employers",
            "rentals",
            "rules",
            "accounts",
            "properties",
            "stripeConnections",
        ]),
        pageSchema,
    ),
}) satisfies z.ZodType<IncomeState>;
export const incomeReceiptsSchema = z.object({
    receipts: z.array(
        z.object({
            source: sourceSchema,
            links: z
                .object({
                    account: recordLinkSchema.nullable(),
                    stripe: recordLinkSchema.nullable(),
                    target: recordLinkSchema.nullable(),
                })
                .optional(),
            accountName: z.string(),
            accountLogo: z.string().nullable().optional(),
            date,
            description: z.string(),
            customerId: z.string().nullable(),
            metadata: z.record(z.string(), z.string()),
            currency: z.string(),
            amount: numeric.nullable(),
            fee: numeric.nullable(),
            net: numeric.nullable(),
            kind: z.enum(["income", "refund", "fee"]),
            observedAt: z.string(),
            relatedPaymentDate: date.optional(),
            isReversal: z.boolean().optional(),
            classification: z.enum([
                "manual",
                "automatic",
                "ambiguous",
                "unassigned",
                "ignored",
                "transfer",
            ]),
            target: targetSchema.nullable(),
            targetName: z.string().nullable(),
            matchingRuleIds: z.array(id),
        }),
    ),
    pagination: pageSchema,
    totals: z.array(
        z.object({
            currency: z.string(),
            received: numeric,
            refunds: numeric,
            fees: numeric,
            net: numeric,
            count: z.number().int().nonnegative(),
            unassigned: z.number().int().nonnegative(),
            ambiguous: z.number().int().nonnegative(),
            unavailable: z.number().int().nonnegative(),
        }),
    ),
    filter: z.object({
        from: date,
        to: date,
        currency: currency.nullable(),
        provider: z.enum(["bank", "stripe"]),
        mode: z.enum(["live", "test"]),
    }),
}) satisfies z.ZodType<IncomeReceipts>;
