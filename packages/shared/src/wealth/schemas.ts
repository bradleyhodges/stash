import { z } from "zod/v4";
import { recurrenceExceptionsSchema } from "../budget/recurrence-schemas";
import { recordHrefSchema, recordLinkSchema } from "../records/schemas";
import { propertyValueResponseSchema } from "./property-valuations";
import { WEALTH_READ_SCOPES } from "./scopes";
import { snapshotDetailsSchema } from "./snapshot-schema";
import { LOAN_SYNCED_FIELDS, type WealthCommand } from "./types";

const ASSET_DETAIL_KINDS = ["vehicle", "property", "other"] as const;

const id = z.string().min(1).max(128);

const name = z.string().trim().min(1).max(160);

const currency = z
    .string()
    .regex(/^[A-Z]{3}$/, "Use a three-letter currency code");

const date = z.iso.date();

const money = z
    .number()
    .finite()
    .min(0)
    .max(1_000_000_000_000)
    .refine(
        (value) =>
            Math.abs(value * 100 - Math.round(value * 100)) <=
            Math.max(1e-7, Number.EPSILON * value * 100),
        "Use at most two decimal places",
    );

const rate = z.number().finite().min(0).max(100);

const precise = z
    .number()
    .finite()
    .min(0)
    .max(1_000_000_000)
    .refine(
        (value) => Number(value.toFixed(8)) === value,
        "Use at most eight decimal places",
    );

const kind = z.enum(["property", "vehicle", "other"]);

const frequency = z.enum([
    "week",
    "fortnight",
    "month",
    "two-months",
    "quarter",
    "year",
]);

const investmentType = z.enum([
    "share",
    "etf",
    "crypto",
    "managed-fund",
    "other",
]);

const links = z
    .array(id)
    .max(4)
    .refine(
        (values) => new Set(values).size === values.length,
        "Select each liability once",
    );

/**
 * Normalizes cleared form fields to `null` while trimming and bounding supplied text.
 *
 * @param max - The maximum length accepted after trimming.
 *
 * @returns A nullable text schema for optional record details.
 */
const optionalText = (
    max: number,
): z.ZodNullable<
    z.ZodPipe<z.ZodString, z.ZodTransform<string | null, string>>
> =>
    z
        .string()
        .trim()
        .max(max)
        .transform((value) => value || null)
        .nullable();

const year = z.number().int().min(1885).max(2100).nullable();

const vehicleDetails = z.strictObject({
    make: optionalText(100),
    model: optionalText(160),
    modelYear: year,
    buildYear: year,
    colour: optionalText(80),
    vin: optionalText(32),
    registrationNumber: optionalText(32),
    registrationState: optionalText(80),
    garagingState: optionalText(80),
    averageAnnualKms: z.number().int().min(0).max(1_000_000).nullable(),
    addedValueAccessories: money.nullable(),
    condition: z.number().int().min(1).max(10).nullable(),
    registrationBudgetId: id.nullable(),
    insuranceBudgetId: id.nullable(),
    servicingBudgetId: id.nullable(),
    // Saved data URLs can exceed the size accepted for new image input
    image: z
        .string()
        .trim()
        .transform((value) => value || null)
        .nullable(),
});

const propertyDetails = z.strictObject({
    countryCode: z
        .string()
        .regex(/^[A-Z]{2}$/)
        .nullable()
        .optional(),
    automaticValuation: z.boolean().optional(),
    addressLine1: optionalText(240),
    addressLine2: optionalText(240),
    addressCity: optionalText(120),
    addressState: optionalText(80),
    addressPostcode: optionalText(20),
    moveInDate: date.nullable(),
    moveOutDate: date.nullable(),
    realestatePropertyId: optionalText(256),
});

const asset = z.strictObject({
    kind,
    name,
    currency,
    purchaseValue: money,
    currentValue: money,
    valuationDate: date.nullable(),
    isPrimaryResidence: z.boolean(),
    vehicle: vehicleDetails
        .extend({ image: optionalText(16_384) })
        .partial()
        .optional(),
    property: propertyDetails.partial().optional(),
    other: z
        .strictObject({
            type: z.enum(["gold", "silver", "platinum", "other"]),
            quantityGrams: z
                .number()
                .finite()
                .positive()
                .max(1_000_000)
                .refine(
                    (value) => Number(value.toFixed(6)) === value,
                    "Use at most six decimal places",
                )
                .nullable(),
        })
        .refine(
            (value) =>
                value.type === "other"
                    ? value.quantityGrams === null
                    : value.quantityGrams !== null,
            "Enter the quantity of metal in grams",
        )
        .optional(),
});

const liability = z
    .strictObject({
        name,
        type: z.enum(["mortgage", "vehicle", "personal", "credit", "other"]),
        currency,
        startBalance: money,
        currentBalance: money,
        interestRate: rate,
        startDate: date.nullable().optional(),
        endDate: date.nullable().optional(),
        repaymentType: z
            .enum(["PRINCIPAL_AND_INTEREST", "INTEREST_ONLY"])
            .nullable()
            .optional(),
        rateType: z.enum(["FIXED", "VARIABLE"]).nullable().optional(),
        syncedFields: z
            .array(z.enum(LOAN_SYNCED_FIELDS))
            .max(7)
            .refine(
                (fields) => new Set(fields).size === fields.length,
                "Select each bank field once",
            )
            .optional(),
        minimumPayment: money,
        creditMinimumPercentage: rate
            .positive()
            .refine(
                (value) => Number(value.toFixed(3)) === value,
                "Use at most three decimal places",
            )
            .nullable()
            .optional(),
        creditMinimumFloor: money.nullable().optional(),
        nextPaymentDate: date.nullable().optional(),
        frequency,
        linkedAccountId: id.nullable(),
        balanceSource: z.enum(["manual", "bank"]).default("manual"),
    })
    .refine(
        (value) =>
            !value.startDate ||
            !value.endDate ||
            value.endDate >= value.startDate,
        {
            path: ["endDate"],
            message: "End date cannot precede the start date",
        },
    );

const budget = z.strictObject({
    name,
    direction: z.enum(["income", "expense"]),
    amount: money,
    currency,
    frequency,
    nextDue: date,
    ...recurrenceExceptionsSchema,
    showInBillsCalendar: z.boolean().optional(),
    notifyUpcomingPayments: z.boolean().optional(),
});

const account = z.strictObject({
    name,
    currency,
    balance: money,
    balanceDate: date,
});

const goal = z.strictObject({
    name,
    currency,
    targetAmount: money.positive(),
    savedAmount: money,
    targetDate: date.nullable(),
});

export const planningSchema = z.strictObject({
    currency: currency.optional(),
    annualIncome: money,
    annualExpenses: money,
    retirementAge: z.number().int().min(18).max(100),
    currentAge: z.number().int().min(18).max(100),
    expectedReturn: z.number().finite().min(-20).max(30),
    inflation: z.number().finite().min(0).max(20),
    withdrawalRate: z.number().finite().positive().max(20),
    includeSuper: z.boolean(),
});

const base = { requestId: z.uuid() };
/** Strict discriminated input schema rejects unknown keys, non-finite amounts and invalid dates. */
export const wealthCommandSchema = z
    .discriminatedUnion("action", [
        z.strictObject({
            ...base,
            action: z.literal("account.nickname"),
            id,
            nickname: optionalText(80),
        }),
        z.strictObject({
            ...base,
            action: z.literal("asset.create"),
            asset,
            finance: z.discriminatedUnion("mode", [
                z.strictObject({ mode: z.literal("outright") }),
                z.strictObject({
                    mode: z.literal("existing"),
                    liabilityIds: links.min(1),
                }),
                z.strictObject({ mode: z.literal("new"), liability }),
            ]),
        }),
        z.strictObject({
            ...base,
            action: z.literal("asset.update"),
            id,
            asset,
            liabilityIds: links,
        }),
        z.strictObject({
            ...base,
            action: z.literal("asset.archive"),
            id,
            kind,
        }),
        z.strictObject({
            ...base,
            action: z.literal("asset.value"),
            id,
            kind,
            value: money,
            date,
        }),
        z.strictObject({
            ...base,
            action: z.literal("liability.create"),
            liability,
        }),
        z.strictObject({
            ...base,
            action: z.literal("liability.update"),
            id,
            liability,
        }),
        z.strictObject({ ...base, action: z.literal("liability.archive"), id }),
        z.strictObject({
            ...base,
            action: z.literal("liability.payment"),
            id,
            principal: money,
            interest: money,
            fees: money,
            date,
        }),
        z.strictObject({ ...base, action: z.literal("budget.create"), budget }),
        z.strictObject({
            ...base,
            action: z.literal("budget.update"),
            id,
            budget,
        }),
        z.strictObject({ ...base, action: z.literal("budget.archive"), id }),
        z.strictObject({
            ...base,
            action: z.literal("investment.trade"),
            holdingId: id.optional(),
            symbol: z.string().trim().min(1).max(32),
            name,
            type: investmentType,
            currency,
            side: z.enum(["buy", "sell"]),
            units: precise.positive(),
            price: precise,
            fees: money,
            date,
        }),
        z.strictObject({
            ...base,
            action: z.literal("investment.price"),
            id,
            price: precise,
            date,
        }),
        z.strictObject({
            ...base,
            action: z.literal("investment.pricing"),
            id,
            source: z.enum(["manual", "stash_pro"]),
        }),
        z.strictObject({
            ...base,
            action: z.literal("investment.dividend"),
            holdingId: id,
            amount: money,
            franking: money,
            withheld: money,
            date,
        }),
        z.strictObject({ ...base, action: z.literal("super.create"), account }),
        z.strictObject({
            ...base,
            action: z.literal("super.update"),
            id,
            account,
        }),
        z.strictObject({
            ...base,
            action: z.literal("super.contribution"),
            accountId: id,
            type: z.enum(["employer", "salary-sacrifice", "personal"]),
            amount: money,
            tax: money,
            date,
        }),
        z.strictObject({ ...base, action: z.literal("goal.create"), goal }),
        z.strictObject({ ...base, action: z.literal("goal.update"), id, goal }),
        z.strictObject({ ...base, action: z.literal("goal.archive"), id }),
        z.strictObject({
            ...base,
            action: z.literal("planning.save"),
            settings: planningSchema,
        }),
        z.strictObject({ ...base, action: z.literal("snapshot.create"), date }),
    ])
    .superRefine((command, context) => {
        // Match nested details to the record kind before checking its date range
        if (
            command.action === "asset.create" ||
            command.action === "asset.update"
        ) {
            for (const detail of ASSET_DETAIL_KINDS) {
                if (command.asset[detail] && command.asset.kind !== detail)
                    context.addIssue({
                        code: "custom",
                        path: ["asset", detail],
                        message: `These details only apply to ${detail} assets`,
                    });
            }

            const property = command.asset.property;
            if (
                property?.moveInDate &&
                property.moveOutDate &&
                property.moveOutDate < property.moveInDate
            )
                context.addIssue({
                    code: "custom",
                    path: ["asset", "property", "moveOutDate"],
                    message: "Move-out date must be on or after move-in date",
                });
        }

        // Resolve existing loan links consistently for asset creation and updates
        if (
            (command.action === "asset.create" ||
                command.action === "asset.update") &&
            command.asset.kind !== "property"
        ) {
            const liabilityIds =
                command.action === "asset.update"
                    ? command.liabilityIds
                    : command.finance.mode === "existing"
                      ? command.finance.liabilityIds
                      : [];

            if (liabilityIds.length > 1)
                context.addIssue({
                    code: "custom",
                    path: ["liabilityIds"],
                    message: "Only property supports multiple loans",
                });
        }

        // A contribution's tax and a distribution's withholding cannot exceed their respective amounts
        if (
            command.action === "super.contribution" &&
            command.tax > command.amount
        )
            context.addIssue({
                code: "custom",
                path: ["tax"],
                message: "Tax cannot exceed the contribution",
            });

        if (
            command.action === "investment.dividend" &&
            command.withheld > command.amount
        )
            context.addIssue({
                code: "custom",
                path: ["withheld"],
                message: "Withholding cannot exceed the cash distribution",
            });
    }) satisfies z.ZodType<WealthCommand>;

export const wealthPaginationSchema = z.strictObject({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const wealthReadQuerySchema = wealthPaginationSchema.extend({
    scope: z.enum(WEALTH_READ_SCOPES).optional(),
});

const numeric = z.number().finite();

const bankLoanTerms = z.object({
    interestRate: rate.optional(),
    startBalance: money.optional(),
    startDate: date.optional(),
    endDate: date.optional(),
    nextPaymentDate: date.optional(),
    loanPurpose: z
        .enum(["OWNER_OCCUPIED", "INVESTMENT", "UNCONSTRAINED"])
        .optional(),
    minimumPayment: money.optional(),
    frequency: frequency.optional(),
    repaymentType: z
        .enum(["PRINCIPAL_AND_INTEREST", "INTEREST_ONLY"])
        .optional(),
    rateType: z.enum(["FIXED", "VARIABLE"]).optional(),
    observedAt: z.string().nullable(),
});

/** Validate the shaped repository result before it crosses into the client. */
export const wealthStateSchema = z.object({
    scope: z.enum(WEALTH_READ_SCOPES).optional(),
    assets: z.array(
        asset.extend({
            valuationSource: z
                .enum(["manual", "goldapi", "stash_pro"])
                .optional(),
            id,
            href: recordHrefSchema.optional(),
            links: z
                .object({
                    liabilities: z.array(recordLinkSchema),
                    registration: recordLinkSchema.nullable(),
                    insurance: recordLinkSchema.nullable(),
                    servicing: recordLinkSchema.nullable(),
                })
                .optional(),
            liabilityIds: links,
            vehicle: vehicleDetails.optional(),
            property: propertyDetails
                .extend({
                    countryCode: z
                        .string()
                        .regex(/^[A-Z]{2}$/)
                        .nullable()
                        .default(null),
                    automaticValuation: z.boolean().default(false),
                    valuationSync: z
                        .object({
                            lastCheckedAt: z.iso.datetime().nullable(),
                            nextCheckAt: z.iso.datetime().nullable(),
                            lastErrorCode: z.string().nullable(),
                            estimate: propertyValueResponseSchema.nullable(),
                        })
                        .default({
                            lastCheckedAt: null,
                            nextCheckAt: null,
                            lastErrorCode: null,
                            estimate: null,
                        }),
                })
                .optional(),
            coverPhotoUrl: z.string().nullable().optional(),
        }),
    ),
    liabilities: z.array(
        liability.extend({
            id,
            href: recordHrefSchema.optional(),
            links: z
                .object({ account: recordLinkSchema.nullable() })
                .optional(),
            effectiveBalance: numeric.nullable(),
            bankObservedAt: z.string().nullable(),
            bankFreshness: z.string().nullable(),
            bankLogo: z.string().nullable().optional(),
            bankLoanTerms: bankLoanTerms.nullable().optional(),
        }),
    ),
    accounts: z.array(
        z.object({
            id,
            href: recordHrefSchema.optional(),
            name: z.string(),
            nickname: z.string().nullable().optional(),
            bankName: z.string().optional(),
            number: z.string().nullable(),
            type: z.string(),
            currency: z.string(),
            balance: numeric.nullable(),
            institution: z.string().nullable(),
            institutionLogo: z.string().nullable().optional(),
            freshness: z.string().nullable(),
            observedAt: z.string().nullable(),
            loanTerms: bankLoanTerms.nullable().optional(),
        }),
    ),
    budgets: z.array(budget.extend({ id, href: recordHrefSchema.optional() })),
    holdings: z.array(
        z.object({
            id,
            href: recordHrefSchema.optional(),
            symbol: z.string(),
            name: z.string(),
            type: investmentType,
            currency,
            units: numeric,
            currentPrice: numeric,
            priceDate: date.nullable(),
            priceSource: z.enum(["manual", "stash_pro"]).optional(),
            priceObservedAt: z.string().nullable().optional(),
            priceFxDate: date.nullable().optional(),
        }),
    ),
    trades: z.array(
        z.object({
            id,
            holdingId: id,
            links: z.object({ holding: recordLinkSchema }).optional(),
            holdingName: z.string(),
            currency,
            side: z.enum(["buy", "sell"]),
            units: numeric,
            price: numeric,
            fees: numeric,
            date,
        }),
    ),
    dividends: z.array(
        z.object({
            id,
            holdingId: id,
            links: z.object({ holding: recordLinkSchema }).optional(),
            holdingName: z.string(),
            currency,
            amount: numeric,
            franking: numeric,
            withheld: numeric,
            date,
        }),
    ),
    superAccounts: z.array(
        account.extend({ id, href: recordHrefSchema.optional() }),
    ),
    superContributions: z.array(
        z.object({
            id,
            accountId: id,
            links: z.object({ super: recordLinkSchema }).optional(),
            accountName: z.string(),
            currency,
            type: z.enum(["employer", "salary-sacrifice", "personal"]),
            amount: numeric,
            tax: numeric,
            date,
        }),
    ),
    goals: z.array(goal.extend({ id, href: recordHrefSchema.optional() })),
    snapshots: z.array(
        z.object({
            captureKind: z.enum(["manual", "daily", "monthly"]).optional(),
            capturedAt: z.string().optional(),
            details: snapshotDetailsSchema.nullable().optional(),
            id,
            date,
            currency,
            assets: numeric,
            liabilities: numeric,
            super: numeric,
            excludedCurrencies: z.array(z.string()),
            incomplete: z.boolean(),
        }),
    ),
    liabilityPayments: z.array(
        z.object({
            id,
            liabilityId: id,
            links: z.object({ liability: recordLinkSchema }).optional(),
            liabilityName: z.string(),
            currency,
            principal: numeric,
            interest: numeric,
            fees: numeric,
            date,
        }),
    ),
    valuations: z.array(
        z.object({
            id,
            assetId: id,
            links: z.object({ asset: recordLinkSchema }).optional(),
            assetName: z.string(),
            currency,
            kind,
            value: numeric,
            date,
        }),
    ),
    planning: planningSchema,
    reportingCurrency: currency,
    summary: z.object({
        assets: numeric,
        liabilities: numeric,
        super: numeric,
        netWorth: numeric,
        investable: numeric,
        excludedCurrencies: z.array(z.string()),
        incomplete: z.boolean(),
        missingBalances: z.number().int().nonnegative(),
    }),
    pagination: z.record(
        z.enum([
            "assets",
            "liabilities",
            "accounts",
            "budgets",
            "holdings",
            "trades",
            "dividends",
            "superAccounts",
            "superContributions",
            "goals",
            "snapshots",
            "liabilityPayments",
            "valuations",
        ]),
        z.object({
            page: z.number().int().positive(),
            limit: z.number().int().positive(),
            total: z.number().int().nonnegative(),
            hasMore: z.boolean(),
        }),
    ),
});
