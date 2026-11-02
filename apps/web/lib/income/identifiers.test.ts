import type {
    IncomeCommand,
    IncomeReceipts,
    IncomeState,
} from "@repo/database/income/types";
import { recordHref, recordLink } from "@repo/database/records/links";
import {
    privateIncomeCommand,
    privateIncomeReceipts,
    privateIncomeState,
    publicIncomeCommand,
    publicIncomeReceipts,
    publicIncomeResult,
    publicIncomeState,
} from "@repo/database/records/wire/income";
import { describe, expect, it } from "vitest";

import {
    incomeCommandSchema,
    incomeReceiptsSchema,
    incomeStateSchema,
} from "./schemas";

const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const requestId = "07589a4a-ec61-4667-9679-51c8ddfa84a1";
const page = { page: 1, limit: 100, total: 1, hasMore: false };
const employer = {
    id,
    href: recordHref("employer", id),
    legalName: "Employer",
    abn: null,
    domain: null,
    shared: false,
};
const employment: IncomeState["employments"][number] = {
    id,
    employerId: id,
    employerName: "Employer",
    employer,
    href: recordHref("employment", id),
    links: {
        account: recordLink("account", id),
        employer: recordLink("employer", id),
    },
    type: "full",
    status: "employed",
    startDate: "2026-01-01",
    resignDate: null,
    endDate: null,
    annualSalary: 100000,
    netPay: 3000,
    currency: "AUD",
    payFrequency: "2w",
    payDayOfWeek: 0,
    payDayOfMonth: null,
    secondPayDayOfMonth: null,
    annualBonusAmount: null,
    annualBonusPercent: null,
    bonusFrequency: null,
    superPercent: 12,
    claimTaxFreeThreshold: true,
    linkedAccountId: id,
};
const rental: IncomeState["rentals"][number] = {
    id,
    name: "Rent",
    propertyId: id,
    propertyName: "House",
    amount: 1000,
    currency: "AUD",
    frequency: "month",
    startDate: "2026-01-01",
    endDate: null,
    nextDue: "2026-10-01",
    linkedAccountId: id,
    href: recordHref("rental", id),
    links: {
        account: recordLink("account", id),
        property: recordLink("property", id),
    },
};
const bankRule: IncomeState["rules"][number] = {
    id,
    name: "Salary",
    provider: "bank",
    field: "description",
    metadataKey: null,
    match: "contains",
    pattern: "Payroll",
    connectionId: id,
    accountId: id,
    target: { type: "employment", id },
    enabled: true,
    links: {
        account: recordLink("account", id),
        stripe: null,
        target: recordLink("employment", id),
    },
};
const stripeRule: IncomeState["rules"][number] = {
    ...bankRule,
    provider: "stripe",
    target: { type: "rental", id },
    links: {
        account: null,
        stripe: recordLink("stripe", id),
        stripeConnections: [recordLink("stripe", id)],
        target: recordLink("rental", id),
    },
};
const collections = {
    employments: [employment],
    employers: [employer],
    rentals: [rental],
    accounts: [
        {
            id,
            href: recordHref("account", id),
            connectionId: id,
            name: "Bank",
            currency: "AUD",
        },
    ],
    properties: [
        {
            id,
            href: recordHref("property", id),
            name: "House",
            currency: "AUD",
        },
    ],
    stripeConnections: [
        {
            id,
            href: recordHref("stripe", id),
            remoteId: "acct_external",
            name: "Business",
            livemode: true,
            disabledAt: null,
            lastSuccessAt: null,
            lastErrorCode: null,
            failureCount: 0,
            nextSyncAt: "2026-10-12T00:00:00Z",
            syncing: false,
        },
    ],
};
const state: IncomeState = {
    ...collections,
    rules: [bankRule, stripeRule],
    references: collections,
    preferences: {
        startOfWeek: 0,
        stripeAvailable: true,
        stripeEnabled: true,
        stripeHasKey: true,
    },
    pagination: {
        employments: page,
        employers: page,
        rentals: page,
        rules: page,
        accounts: page,
        properties: page,
        stripeConnections: page,
    },
};
const receipt: IncomeReceipts["receipts"][number] = {
    source: {
        provider: "bank",
        connectionId: id,
        accountId: id,
        transactionId: id,
    },
    links: {
        account: recordLink("account", id),
        stripe: null,
        target: recordLink("employment", id),
    },
    accountName: "Bank",
    date: "2026-10-01",
    description: "Payroll",
    customerId: null,
    metadata: {},
    currency: "AUD",
    amount: 3000,
    fee: 0,
    net: 3000,
    kind: "income",
    observedAt: "2026-10-01T00:00:00Z",
    classification: "automatic",
    target: { type: "employment", id },
    targetName: "Employer",
    matchingRuleIds: [id],
};

describe("income public identifiers", () => {
    it("covers every state collection, selected reference and provider scope", () => {
        const value = publicIncomeState(state);
        expect(privateIncomeState(value)).toEqual(state);
        expect(publicIncomeState(value)).toEqual(value);
        expect(incomeStateSchema.parse(value)).toEqual(value);
        expect(value.employments[0]).toMatchObject({
            id: `employment_${id}`,
            employerId: `employer_${id}`,
            linkedAccountId: `account_${id}`,
            employer: { id: `employer_${id}` },
        });
        expect(value.rentals[0]).toMatchObject({
            id: `rental_${id}`,
            propertyId: `property_${id}`,
            linkedAccountId: `account_${id}`,
        });
        expect(value.rules[0]).toMatchObject({
            id: `income_rule_${id}`,
            connectionId: `connection_${id}`,
            accountId: `account_${id}`,
        });
        expect(value.rules[1]).toMatchObject({
            connectionId: `connection_${id}`,
            accountId: `connection_${id}`,
            target: { id: `rental_${id}` },
        });
        expect(value.stripeConnections[0]).toMatchObject({
            id: `connection_${id}`,
            remoteId: "acct_external",
        });
        expect(value.references.accounts[0]).toMatchObject({
            id: `account_${id}`,
            connectionId: `connection_${id}`,
        });
    });
    it("encodes bank and Stripe receipt identities, targets and rule references", () => {
        const raw: IncomeReceipts = {
            receipts: [
                receipt,
                {
                    ...receipt,
                    source: {
                        provider: "stripe",
                        connectionId: id,
                        transactionId: id,
                    },
                    target: { type: "rental", id },
                },
            ],
            pagination: page,
            totals: [],
            filter: {
                from: "2026-10-01",
                to: "2026-10-12",
                currency: null,
                provider: "bank",
                mode: "live",
            },
        };
        const value = publicIncomeReceipts(raw);
        expect(privateIncomeReceipts(value)).toEqual(raw);
        expect(incomeReceiptsSchema.parse(value)).toEqual(value);
        expect(value.receipts[0]).toMatchObject({
            source: {
                connectionId: `connection_${id}`,
                accountId: `account_${id}`,
                transactionId: `txn_${id}`,
            },
            target: { id: `employment_${id}` },
            matchingRuleIds: [`income_rule_${id}`],
        });
        expect(value.receipts[1]).toMatchObject({
            source: {
                connectionId: `connection_${id}`,
                transactionId: `txn_${id}`,
            },
            target: { id: `rental_${id}` },
        });
    });
    it("retains public form identifiers after validation and preserves retry UUIDs", () => {
        const raw: IncomeCommand = {
            requestId,
            action: "rule.update",
            id,
            rule: stripeRule,
        };
        const { id: _id, links: _links, ...rule } = stripeRule;
        const command = publicIncomeCommand({ ...raw, rule });
        expect(incomeCommandSchema.parse(command)).toEqual(command);
        expect(privateIncomeCommand(command)).toEqual({ ...raw, rule });
        expect(command.requestId).toBe(requestId);
        expect(publicIncomeResult(command, { success: true, id })).toEqual({
            success: true,
            id: `income_rule_${id}`,
        });
    });
    it.each([id, `account_${id}`, "employment_invalid"])(
        "rejects unprefixed and wrong-resource IDs %s",
        (invalid) => {
            const command = {
                requestId,
                action: "employment.archive",
                id: invalid,
            };
            expect(incomeCommandSchema.safeParse(command).success).toBe(false);
        },
    );
    it("rejects raw nested transaction IDs and wrong resource references", () => {
        const source = {
            provider: "bank",
            connectionId: `connection_${id}`,
            accountId: `account_${id}`,
            transactionId: id,
        };
        expect(
            incomeCommandSchema.safeParse({
                requestId,
                action: "receipt.clear",
                source,
            }).success,
        ).toBe(false);
        const value = publicIncomeState(state);
        value.references.employers[0].id = `account_${id}`;
        expect(incomeStateSchema.safeParse(value).success).toBe(false);
    });
});
