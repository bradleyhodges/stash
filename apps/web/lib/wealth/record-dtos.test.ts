import {
    incomeReceiptsSchema,
    incomeStateSchema,
} from "@repo/database/income/schemas";
import { recordLink } from "@repo/database/records/links";
import { recordLinkSchema } from "@repo/database/records/schemas";
import type { Tables } from "@repo/database/types/supabase";
import { wealthStateSchema } from "@repo/database/wealth/schemas";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: vi.fn(),
}));
const {
    propertyAsset,
    vehicleAsset,
    otherAsset,
    liabilityDto,
    portfolioFromRows,
} = await import("@repo/database/wealth/read");
const { employerDto, employmentDto, rentalDto, ruleDto, stripeDto } =
    await import("@repo/database/income/read");

describe("financial response links", () => {
    it("retains property debts and vehicle expense identities through response validation", () => {
        const property = propertyAsset({
            id: "home",
            name: "Home",
            currency: "AUD",
            purchase_value: 100,
            current_value: 200,
            valuation_date: null,
            loan1_linked_liability: "loan",
            loan2_linked_liability: null,
            loan3_linked_liability: null,
            loan4_linked_liability: null,
            is_primary_residence: true,
            address_line_1: null,
            address_line_2: null,
            address_city: null,
            address_state: null,
            address_postcode: null,
            move_in_date: null,
            move_out_date: null,
            au_realestate_property_id: null,
        } as Tables<"property">);
        const parsed = wealthStateSchema.shape.assets.element.parse(property);
        expect(parsed.href).toBe("/property/home");
        expect(parsed.links?.liabilities).toEqual([
            recordLink("liability", "loan"),
        ]);
        const vehicle = vehicleAsset({
            id: "car",
            loan_linked_liability: "car-loan",
            registration_linked_budget: "rego",
            insurance_linked_budget: null,
            servicing_linked_budget: "service",
        } as Tables<"vehicle">);
        expect(vehicle).toMatchObject({
            href: "/vehicles/car",
            links: {
                liabilities: [recordLink("liability", "car-loan")],
                registration: recordLink("budget", "rego"),
                insurance: null,
                servicing: recordLink("budget", "service"),
            },
        });
        expect(
            otherAsset({
                id: "watch",
                linked_liability: null,
            } as Tables<"other_asset">),
        ).toMatchObject({ href: "/assets/watch", links: { liabilities: [] } });
    });

    it("adds account, investment and super record destinations without changing their IDs", () => {
        expect(
            liabilityDto(
                { id: "loan", linked_account: "bank/a" } as Tables<"liability">,
                [],
            ),
        ).toMatchObject({
            href: "/liabilities/loan",
            linkedAccountId: "bank/a",
            links: { account: recordLink("account", "bank/a") },
        });
        const portfolio = portfolioFromRows(
            [],
            [],
            [],
            [],
            [],
            [{ id: "holding" } as Tables<"holding">],
            [{ id: "fund" } as Tables<"super_account">],
        );
        expect(portfolio.holdings[0].href).toBe("/investments/holding");
        expect(portfolio.superAccounts[0].href).toBe("/super/fund");
    });

    it("preserves links on income destinations and resolves Stripe provider IDs to connection IDs", () => {
        const employer = employerDto({
            id: "company",
            legal_name: "Company",
            au_abn: null,
            domain: null,
            user: null,
        } as Tables<"employer">);
        const job = employmentDto(
            {
                id: "job",
                employer: "company",
                pay_currency: "AUD",
                linked_pay_account: "bank",
            } as Tables<"employment">,
            [employer],
        );
        expect(job).toMatchObject({
            href: "/income/employment/job",
            employer: { href: "/income/employers/company" },
            links: {
                employer: recordLink("employer", "company"),
                account: recordLink("account", "bank"),
            },
        });
        expect(
            employmentDto(
                {
                    id: "job",
                    employer: "foreign",
                    pay_currency: "AUD",
                    linked_pay_account: null,
                } as Tables<"employment">,
                [],
            ).links,
        ).toEqual({ account: null, employer: null });
        const rental = rentalDto(
            {
                id: "rent",
                property_id: "home",
                linked_account: null,
            } as Tables<"rental_income">,
            "Home",
        );
        expect(rental).toMatchObject({
            href: "/income/rental/rent",
            links: { account: null, property: recordLink("property", "home") },
        });
        const stripe = {
            id: "2405db7e-cb3b-47fd-b04d-f8fb1a412384",
            account_id: "acct_provider",
        } as Tables<"stripe_connection">;
        expect(stripeDto(stripe).href).toBe(`/income/stripe/${stripe.id}`);
        const rule = ruleDto(
            {
                id: "rule",
                provider: "stripe",
                account_id: stripe.account_id,
                connection_id: null,
                target_type: "rental",
                target_id: "rent",
            } as Tables<"income_rule">,
            [stripe],
        );
        const sameProviderAccount = {
            ...stripe,
            id: "b7b5d44b-d09a-4b09-9b9c-d1a71055c1ed",
        };
        const ambiguous = ruleDto(
            {
                id: "rule",
                provider: "stripe",
                account_id: stripe.account_id,
                connection_id: null,
                target_type: "transfer",
                target_id: null,
            } as Tables<"income_rule">,
            [stripe, sameProviderAccount],
        );
        expect(ambiguous.links).toMatchObject({
            stripe: null,
            stripeConnections: [
                recordLink("stripe", stripe.id),
                recordLink("stripe", sameProviderAccount.id),
            ],
        });
        expect(rule.links).toEqual({
            account: null,
            stripe: recordLink("stripe", stripe.id),
            stripeConnections: [recordLink("stripe", stripe.id)],
            target: recordLink("rental", "rent"),
        });
    });

    it("keeps relationship fields through income validation and rejects forged destinations", () => {
        const links = {
            account: recordLink("account", "bank"),
            stripe: null,
            target: recordLink("employment", "job"),
        };
        const receipt = {
            source: {
                provider: "bank",
                accountId: "bank",
                connectionId: "conn",
                transactionId: "txn",
            },
            accountName: "Bank",
            date: "2026-10-01",
            description: "Pay",
            customerId: null,
            metadata: {},
            currency: "AUD",
            amount: 10,
            fee: 0,
            net: 10,
            kind: "income",
            observedAt: "2026-10-01",
            classification: "manual",
            target: { type: "employment", id: "job" },
            targetName: "Company",
            matchingRuleIds: [],
            links,
        };
        expect(
            incomeReceiptsSchema.shape.receipts.element.parse(receipt).links,
        ).toEqual(links);
        expect(
            incomeStateSchema.shape.accounts.element.parse({
                id: "bank",
                href: "/accounts/bank",
                name: "Bank",
                currency: "AUD",
                connectionId: "conn",
            }).href,
        ).toBe("/accounts/bank");
        expect(
            recordLinkSchema.safeParse({
                type: "account",
                id: "bank",
                href: "https://evil.test/accounts/bank",
            }).success,
        ).toBe(false);
        expect(
            recordLinkSchema.safeParse({
                type: "account",
                id: "bank",
                href: "/accounts/other",
            }).success,
        ).toBe(false);
    });
});
