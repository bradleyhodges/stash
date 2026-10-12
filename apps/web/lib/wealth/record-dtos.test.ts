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
            id: "00000000000000000000000001",
            name: "Home",
            currency: "AUD",
            purchase_value: 100,
            current_value: 200,
            valuation_date: null,
            loan1_linked_liability: "00000000000000000000000002",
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
        expect(parsed.href).toBe(
            "/property/property_00000000000000000000000001",
        );
        expect(parsed.links?.liabilities).toEqual([
            recordLink("liability", "00000000000000000000000002"),
        ]);
        const vehicle = vehicleAsset({
            id: "00000000000000000000000003",
            loan_linked_liability: "00000000000000000000000004",
            registration_linked_budget: "00000000000000000000000005",
            insurance_linked_budget: null,
            servicing_linked_budget: "00000000000000000000000006",
        } as Tables<"vehicle">);
        expect(vehicle).toMatchObject({
            href: "/vehicles/vehicle_00000000000000000000000003",
            links: {
                liabilities: [
                    recordLink("liability", "00000000000000000000000004"),
                ],
                registration: recordLink(
                    "budget",
                    "00000000000000000000000005",
                ),
                insurance: null,
                servicing: recordLink("budget", "00000000000000000000000006"),
            },
        });
        expect(
            otherAsset({
                id: "00000000000000000000000007",
                linked_liability: null,
            } as Tables<"other_asset">),
        ).toMatchObject({
            href: "/assets/asset_00000000000000000000000007",
            links: { liabilities: [] },
        });
    });

    it("adds account, investment and super record destinations without changing their IDs", () => {
        expect(
            liabilityDto(
                {
                    id: "00000000000000000000000002",
                    linked_account: "00000000000000000000000008",
                } as Tables<"liability">,
                [],
            ),
        ).toMatchObject({
            href: "/liabilities/liability_00000000000000000000000002",
            linkedAccountId: "00000000000000000000000008",
            links: {
                account: recordLink("account", "00000000000000000000000008"),
            },
        });
        const portfolio = portfolioFromRows(
            [],
            [],
            [],
            [],
            [],
            [
                {
                    id: "00000000000000000000000009",
                } as Tables<"holding">,
            ],
            [{ id: "00000000000000000000000010" } as Tables<"super_account">],
        );
        expect(portfolio.holdings[0].href).toBe(
            "/investments/holding_00000000000000000000000009",
        );
        expect(portfolio.superAccounts[0].href).toBe(
            "/super/super_00000000000000000000000010",
        );
    });

    it("preserves income links and scopes Stripe rules to local connections", () => {
        const employer = employerDto({
            id: "00000000000000000000000011",
            legal_name: "Company",
            au_abn: null,
            domain: null,
            user: null,
        } as Tables<"employer">);
        const job = employmentDto(
            {
                id: "00000000000000000000000012",
                employer: "00000000000000000000000011",
                pay_currency: "AUD",
                linked_pay_account: "00000000000000000000000013",
            } as Tables<"employment">,
            [employer],
        );
        expect(job).toMatchObject({
            href: "/income/employment/employment_00000000000000000000000012",
            employer: {
                href: "/income/employers/employer_00000000000000000000000011",
            },
            links: {
                employer: recordLink("employer", "00000000000000000000000011"),
                account: recordLink("account", "00000000000000000000000013"),
            },
        });
        expect(
            employmentDto(
                {
                    id: "00000000000000000000000012",
                    employer: "00000000000000000000000014",
                    pay_currency: "AUD",
                    linked_pay_account: null,
                } as Tables<"employment">,
                [],
            ).links,
        ).toEqual({ account: null, employer: null });
        const rental = rentalDto(
            {
                id: "00000000000000000000000015",
                property_id: "00000000000000000000000001",
                linked_account: null,
            } as Tables<"rental_income">,
            "Home",
        );
        expect(rental).toMatchObject({
            href: "/income/rental/rental_00000000000000000000000015",
            links: {
                account: null,
                property: recordLink("property", "00000000000000000000000001"),
            },
        });
        const stripe = {
            id: "00000000000000000000000019",
            remote_id: "acct_provider",
            user: "owner",
            name: "Stripe account",
            livemode: true,
            disabled_at: null,
            failure_count: 0,
            last_error_code: null,
            last_success_at: null,
            lease_token: null,
            lease_until: null,
            next_sync_at: "2026-10-12T00:00:00Z",
            sync_cursor: null,
            sync_from: 0,
            sync_until: null,
        } as Tables<"stripe_connection">;
        expect(stripeDto(stripe).href).toBe(
            `/income/stripe/connection_${stripe.id}`,
        );
        expect(stripeDto(stripe)).toMatchObject({
            id: stripe.id,
            remoteId: "acct_provider",
        });
        const rule = ruleDto(
            {
                id: "00000000000000000000000016",
                provider: "stripe",
                account_id: stripe.id,
                connection_id: null,
                target_type: "rental",
                target_id: "00000000000000000000000015",
            } as Tables<"income_rule">,
            [stripe],
        );
        const sameProviderAccount = {
            ...stripe,
            id: "00000000000000000000000020",
        };
        const scoped = ruleDto(
            {
                id: "00000000000000000000000016",
                provider: "stripe",
                account_id: stripe.id,
                connection_id: null,
                target_type: "transfer",
                target_id: null,
            } as Tables<"income_rule">,
            [stripe, sameProviderAccount],
        );
        expect(scoped.links).toMatchObject({
            stripe: recordLink("stripe", stripe.id),
            stripeConnections: [recordLink("stripe", stripe.id)],
        });
        expect(rule.links).toEqual({
            account: null,
            stripe: recordLink("stripe", stripe.id),
            stripeConnections: [recordLink("stripe", stripe.id)],
            target: recordLink("rental", "00000000000000000000000015"),
        });
    });

    it("keeps relationship fields through income validation and rejects forged destinations", () => {
        const links = {
            account: recordLink("account", "00000000000000000000000013"),
            stripe: null,
            target: recordLink("employment", "00000000000000000000000012"),
        };
        const receipt = {
            source: {
                provider: "bank",
                accountId: "00000000000000000000000013",
                connectionId: "00000000000000000000000017",
                transactionId: "00000000000000000000000018",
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
            target: { type: "employment", id: "00000000000000000000000012" },
            targetName: "Company",
            matchingRuleIds: [],
            links,
        };
        expect(
            incomeReceiptsSchema.shape.receipts.element.parse(receipt).links,
        ).toEqual(links);
        expect(
            incomeStateSchema.shape.accounts.element.parse({
                id: "00000000000000000000000013",
                href: "/accounts/account_00000000000000000000000013",
                name: "Bank",
                currency: "AUD",
                connectionId: "00000000000000000000000017",
            }).href,
        ).toBe("/accounts/account_00000000000000000000000013");
        expect(
            recordLinkSchema.safeParse({
                type: "account",
                id: "account_00000000000000000000000013",
                href: "https://evil.test/accounts/bank",
            }).success,
        ).toBe(false);
        expect(
            recordLinkSchema.safeParse({
                type: "account",
                id: "account_00000000000000000000000013",
                href: "/accounts/account_00000000000000000000000014",
            }).success,
        ).toBe(false);
    });
});
