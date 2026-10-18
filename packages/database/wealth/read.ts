import "server-only";
import { collectRows, pageRows, queryData, queryTimeout } from "../query";
import { toPublicId } from "../records/identifiers";
import { recordHref, recordLink } from "../records/links";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import { readBankAccounts } from "./accounts";
import { creditCardMinimum } from "./credit-card-minimum";
import { resolveLoanTerms } from "./loan-terms";
import {
    HOLDING_COLUMNS,
    type HoldingRow,
    LIABILITY_COLUMNS,
    type LiabilityRow,
    OTHER_ASSET_COLUMNS,
    type OtherAssetRow,
    PROPERTY_COLUMNS,
    type PropertyRow,
    SUPER_ACCOUNT_COLUMNS,
    type SuperAccountRow,
    VEHICLE_COLUMNS,
    VEHICLE_SUMMARY_COLUMNS,
    type VehicleRow,
} from "./rows";
import type { WealthReadScope } from "./scopes";
import { snapshotDetailsSchema } from "./snapshot-details";
import { calculateWealthSummary } from "./summary";
import {
    type Asset,
    type BankAccount,
    DEFAULT_PLANNING_SETTINGS,
    type Frequency,
    type Holding,
    type Liability,
    LOAN_SYNCED_FIELDS,
    type LoanSyncedField,
    type WealthState,
} from "./types";

const defined = (value: string | null): value is string => value !== null;
export function propertyAsset(row: PropertyRow): Asset {
    return {
        id: row.id,
        kind: "property",
        href: recordHref("property", row.id),
        links: {
            liabilities: [
                row.loan1_linked_liability,
                row.loan2_linked_liability,
                row.loan3_linked_liability,
                row.loan4_linked_liability,
            ]
                .filter(defined)
                .map((id) => recordLink("liability", id)),
            registration: null,
            insurance: null,
            servicing: null,
        },
        name: row.name ?? "Property",
        currency: row.currency,
        purchaseValue: row.wealth_purchase_value ?? row.purchase_value,
        currentValue: row.wealth_current_value ?? row.current_value,
        valuationDate: row.valuation_date,
        liabilityIds: [
            row.loan1_linked_liability,
            row.loan2_linked_liability,
            row.loan3_linked_liability,
            row.loan4_linked_liability,
        ].filter(defined),
        isPrimaryResidence: row.is_primary_residence,
        coverPhotoUrl: row.cover_photo_path
            ? `/api/properties/${toPublicId("property", row.id)}/cover?v=${encodeURIComponent(row.cover_photo_path.split("/").pop() ?? "")}`
            : null,
        property: {
            addressLine1: row.address_line_1,
            addressLine2: row.address_line_2,
            addressCity: row.address_city,
            addressState: row.address_state,
            addressPostcode: row.address_postcode,
            moveInDate: row.move_in_date,
            moveOutDate: row.move_out_date,
            realestatePropertyId: row.au_realestate_property_id,
        },
    };
}
export function vehicleAsset(row: VehicleRow): Asset {
    return {
        id: row.id,
        kind: "vehicle",
        href: recordHref("vehicle", row.id),
        links: {
            liabilities: [row.loan_linked_liability]
                .filter(defined)
                .map((id) => recordLink("liability", id)),
            registration: row.registration_linked_budget
                ? recordLink("budget", row.registration_linked_budget)
                : null,
            insurance: row.insurance_linked_budget
                ? recordLink("budget", row.insurance_linked_budget)
                : null,
            servicing: row.servicing_linked_budget
                ? recordLink("budget", row.servicing_linked_budget)
                : null,
        },
        name: row.name ?? "Vehicle",
        currency: row.currency,
        purchaseValue: row.wealth_purchase_value ?? row.purchase_value,
        currentValue: row.wealth_current_value ?? row.current_value,
        valuationDate: row.valuation_date,
        liabilityIds: [row.loan_linked_liability].filter(defined),
        isPrimaryResidence: false,
        vehicle: {
            make: row.make,
            model: row.model,
            modelYear: row.model_year,
            buildYear: row.build_year,
            colour: row.colour,
            vin: row.vin,
            registrationNumber: row.registration_number,
            registrationState: row.registration_state,
            garagingState: row.garaging_state,
            averageAnnualKms: row.average_annual_kms,
            addedValueAccessories: row.added_value_accessories,
            condition: row.condition,
            registrationBudgetId: row.registration_linked_budget,
            insuranceBudgetId: row.insurance_linked_budget,
            servicingBudgetId: row.servicing_linked_budget,
            image: row.image,
        },
    };
}
export function otherAsset(row: OtherAssetRow): Asset {
    return {
        id: row.id,
        kind: "other",
        href: recordHref("asset", row.id),
        links: {
            liabilities: [row.linked_liability]
                .filter(defined)
                .map((id) => recordLink("liability", id)),
            registration: null,
            insurance: null,
            servicing: null,
        },
        name: row.name,
        currency: row.currency,
        purchaseValue: row.purchase_value,
        currentValue: row.current_value,
        valuationDate: row.valuation_date,
        liabilityIds: [row.linked_liability].filter(defined),
        isPrimaryResidence: false,
        other: {
            type: (row.asset_type ?? "other") as NonNullable<
                Asset["other"]
            >["type"],
            quantityGrams: row.quantity_grams ?? null,
        },
        valuationSource: row.metal_price_id ? "goldapi" : "manual",
    };
}
export function liabilityDto(
    row: LiabilityRow,
    accounts: BankAccount[],
): Liability {
    const bank = accounts.find((a) => a.id === row.linked_account);
    const currentBalance = row.current_balance ?? row.start_balance;
    const hasCreditRule =
        row.credit_minimum_percentage != null &&
        (row.wealth_type === "credit" ||
            (!row.wealth_type && row.type === "credit_card"));
    const syncedFields = (row.synced_fields ?? []).filter(
        (field): field is LoanSyncedField =>
            LOAN_SYNCED_FIELDS.some((known) => known === field) &&
            !(hasCreditRule && field === "minimumPayment"),
    );
    const result = resolveLoanTerms<Liability>(
        {
            id: row.id,
            name: row.name ?? "Liability",
            href: recordHref("liability", row.id),
            links: {
                account: row.linked_account
                    ? recordLink("account", row.linked_account)
                    : null,
            },
            type: (row.wealth_type ??
                { car: "vehicle", credit_card: "credit", loan: "personal" }[
                    row.type as "car" | "credit_card" | "loan"
                ] ??
                "other") as Liability["type"],
            currency: row.currency,
            startBalance: row.wealth_start_balance ?? row.start_balance,
            currentBalance,
            interestRate:
                row.wealth_interest_rate ?? row.interest_rate_annum ?? 0,
            startDate: row.start_date,
            endDate: row.end_date,
            repaymentType: row.repayment_type as Liability["repaymentType"],
            rateType: row.rate_type as Liability["rateType"],
            syncedFields,
            bankLoanTerms: bank?.loanTerms ?? null,
            nextPaymentDate: row.next_payment_date,
            minimumPayment:
                row.wealth_minimum_payment ?? row.min_payment_amount ?? 0,
            creditMinimumPercentage: row.credit_minimum_percentage ?? null,
            creditMinimumFloor: row.credit_minimum_floor ?? null,
            frequency: (row.wealth_frequency ??
                (row.min_payment_freq === "annum"
                    ? "year"
                    : row.min_payment_freq === "week"
                      ? "week"
                      : row.min_payment_freq === "fortnight"
                        ? "fortnight"
                        : "month")) as Frequency,
            linkedAccountId: row.linked_account,
            balanceSource: row.balance_source as "manual" | "bank",
            effectiveBalance:
                row.balance_source === "bank"
                    ? bank?.currency === row.currency && bank.balance !== null
                        ? Math.max(-bank.balance, 0)
                        : null
                    : currentBalance,
            bankFreshness: bank?.freshness ?? null,
            bankObservedAt: bank?.observedAt ?? null,
            bankLogo: bank?.institutionLogo ?? null,
        },
        syncedFields,
        bank && bank.currency === row.currency ? bank.loanTerms : null,
    );
    if (hasCreditRule && row.credit_minimum_percentage != null) {
        result.frequency = "month";
        result.minimumPayment =
            result.effectiveBalance === null
                ? 0
                : creditCardMinimum(
                      result.effectiveBalance,
                      row.credit_minimum_percentage,
                      row.credit_minimum_floor,
                  );
    }
    return result;
}
/** Complete bounded portfolio inputs are shared by the dashboard and daily snapshots. */
export async function readPortfolio(
    userId: string,
    db: SupabaseClient,
    { includeVehicleImages = true }: { includeVehicleImages?: boolean } = {},
) {
    const [properties, vehicles, others, debts, accounts, holdings, supers] =
        await Promise.all([
            collectRows((a, b) =>
                db
                    .from("property")
                    .select(PROPERTY_COLUMNS)
                    .eq("user", userId)
                    .order("id", { ascending: false })
                    .range(a, b)
                    .abortSignal(queryTimeout()),
            ),
            includeVehicleImages
                ? collectRows((a, b) =>
                      db
                          .from("vehicle")
                          .select(VEHICLE_COLUMNS)
                          .eq("user", userId)
                          .order("id", { ascending: false })
                          .range(a, b)
                          .abortSignal(queryTimeout()),
                  )
                : collectRows((a, b) =>
                      db
                          .from("vehicle")
                          .select(VEHICLE_SUMMARY_COLUMNS)
                          .eq("user", userId)
                          .order("id", { ascending: false })
                          .range(a, b)
                          .abortSignal(queryTimeout()),
                  ).then((rows) =>
                      rows.map((row) => ({ ...row, image: null })),
                  ),
            collectRows((a, b) =>
                db
                    .from("other_asset")
                    .select(OTHER_ASSET_COLUMNS)
                    .eq("user", userId)
                    .order("id", { ascending: false })
                    .range(a, b)
                    .abortSignal(queryTimeout()),
            ),
            collectRows((a, b) =>
                db
                    .from("liability")
                    .select(LIABILITY_COLUMNS)
                    .eq("user", userId)
                    .order("id", { ascending: false })
                    .range(a, b)
                    .abortSignal(queryTimeout()),
            ),
            readBankAccounts(userId, db),
            collectRows((a, b) =>
                db
                    .from("holding")
                    .select(HOLDING_COLUMNS)
                    .eq("user", userId)
                    .order("id", { ascending: false })
                    .range(a, b)
                    .abortSignal(queryTimeout()),
            ),
            collectRows((a, b) =>
                db
                    .from("super_account")
                    .select(SUPER_ACCOUNT_COLUMNS)
                    .eq("user", userId)
                    .order("id", { ascending: false })
                    .range(a, b)
                    .abortSignal(queryTimeout()),
            ),
        ]);
    return portfolioFromRows(
        properties,
        vehicles,
        others,
        debts,
        accounts,
        holdings,
        supers,
    );
}
export function portfolioFromRows(
    properties: PropertyRow[],
    vehicles: VehicleRow[],
    others: OtherAssetRow[],
    debts: LiabilityRow[],
    accounts: BankAccount[],
    holdings: HoldingRow[],
    supers: SuperAccountRow[],
) {
    const allAssets = [
        ...properties.map(propertyAsset),
        ...vehicles.map(vehicleAsset),
        ...others.map(otherAsset),
    ];
    const assets = [
        ...properties.filter((a) => !a.deleted_at).map(propertyAsset),
        ...vehicles.filter((a) => !a.deleted_at).map(vehicleAsset),
        ...others.filter((a) => !a.deleted_at).map(otherAsset),
    ].sort((a, b) => b.id.localeCompare(a.id));
    const liabilities = debts
        .filter((l) => !l.deleted_at)
        .map((l) => liabilityDto(l, accounts));
    const holdingDtos: Holding[] = holdings.map((h) => ({
        id: h.id,
        href: recordHref("holding", h.id),
        symbol: h.symbol,
        name: h.name,
        type: h.type as Holding["type"],
        currency: h.currency,
        units: h.units,
        currentPrice: h.current_price,
        priceDate: h.price_date,
    }));
    const superAccounts = supers.map((s) => ({
        id: s.id,
        href: recordHref("super", s.id),
        name: s.name,
        currency: s.currency,
        balance: s.balance,
        balanceDate: s.balance_date,
    }));
    return {
        assets,
        allAssets,
        liabilities,
        allLiabilities: debts,
        accounts,
        holdings: holdingDtos,
        superAccounts,
    };
}

/** Scoped reads preserve complete portfolio totals and omit unrelated supporting queries. */
export async function readWealth(
    userId: string,
    page = 1,
    limit = 100,
    scope: WealthReadScope = "all",
): Promise<WealthState> {
    const db = await createSupabaseServiceClient();
    const from = (page - 1) * limit,
        to = page * limit - 1;
    const emptyCollection: { data: never[]; count: number; error: null } = {
        data: [],
        count: 0,
        error: null,
    };
    const [
        portfolio,
        budgets,
        goals,
        trades,
        dividends,
        contributions,
        payments,
        valuations,
        snapshots,
        planning,
    ] = await Promise.all([
        readPortfolio(userId, db, {
            includeVehicleImages: scope === "all" || scope === "vehicles",
        }),
        scope === "all"
            ? db
                  .from("budget")
                  .select(
                      "id,name,direction,amount,currency,frequency,next_due",
                      { count: "exact" },
                  )
                  .eq("user", userId)
                  .is("deleted_at", null)
                  .order("id", { ascending: false })
                  .range(from, to)
                  .abortSignal(queryTimeout())
            : emptyCollection,
        scope === "all" || scope === "goals"
            ? db
                  .from("wealth_goal")
                  .select(
                      "id,name,currency,target_amount,saved_amount,target_date",
                      { count: "exact" },
                  )
                  .eq("user", userId)
                  .is("deleted_at", null)
                  .order("id", { ascending: false })
                  .range(from, to)
                  .abortSignal(queryTimeout())
            : emptyCollection,
        scope === "all" || scope === "investments"
            ? db
                  .from("trade")
                  .select("id,holding_id,side,units,price,fees,date", {
                      count: "exact",
                  })
                  .eq("user", userId)
                  .order("id", { ascending: false })
                  .range(from, to)
                  .abortSignal(queryTimeout())
            : emptyCollection,
        scope === "all" || scope === "investments"
            ? db
                  .from("dividend")
                  .select("id,holding_id,amount,franking,withheld,date", {
                      count: "exact",
                  })
                  .eq("user", userId)
                  .order("id", { ascending: false })
                  .range(from, to)
                  .abortSignal(queryTimeout())
            : emptyCollection,
        scope === "all" || scope === "super"
            ? db
                  .from("super_contribution")
                  .select("id,account_id,type,amount,tax,date", {
                      count: "exact",
                  })
                  .eq("user", userId)
                  .order("id", { ascending: false })
                  .range(from, to)
                  .abortSignal(queryTimeout())
            : emptyCollection,
        scope === "all" || scope === "history"
            ? db
                  .from("liability_payment")
                  .select("id,liability_id,principal,interest,fees,date", {
                      count: "exact",
                  })
                  .eq("user", userId)
                  .order("id", { ascending: false })
                  .range(from, to)
                  .abortSignal(queryTimeout())
            : emptyCollection,
        scope === "all" || scope === "history"
            ? db
                  .from("asset_valuation")
                  .select("id,asset_id,kind,value,date", { count: "exact" })
                  .eq("user", userId)
                  .order("id", { ascending: false })
                  .range(from, to)
                  .abortSignal(queryTimeout())
            : emptyCollection,
        scope === "all" || scope === "overview" || scope === "history"
            ? db
                  .from("wealth_snapshot")
                  .select(
                      "capture_kind,created_at,details,id,date,currency,assets,liabilities,super,excluded_currencies,incomplete",
                      { count: "exact" },
                  )
                  .eq("user", userId)
                  .order("id", { ascending: false })
                  .range(from, to)
                  .abortSignal(queryTimeout())
            : emptyCollection,
        scope === "all" || scope === "planning"
            ? db
                  .from("wealth_planning")
                  .select(
                      "annual_income,annual_expenses,retirement_age,current_age,expected_return,inflation,withdrawal_rate,include_super",
                  )
                  .eq("user", userId)
                  .abortSignal(queryTimeout())
                  .maybeSingle()
            : { data: null, error: null },
    ]);
    const assets = pageRows(portfolio.assets, page, limit),
        liabilities = pageRows(portfolio.liabilities, page, limit),
        accounts = pageRows(portfolio.accounts, page, limit),
        holdings = pageRows(portfolio.holdings, page, limit),
        superAccounts = pageRows(portfolio.superAccounts, page, limit);
    const meta = (result: { count: number | null }) => ({
        page,
        limit,
        total: result.count ?? 0,
        hasMore: page * limit < (result.count ?? 0),
    });
    const p = queryData(planning);
    const holdingContext = (id: string) => {
        const h = portfolio.holdings.find((h) => h.id === id);
        return {
            holdingId: id,
            links: { holding: recordLink("holding", id) },
            holdingName: h?.name ?? "Investment",
            currency: h?.currency ?? "UNKNOWN",
        };
    };
    return {
        ...(scope === "all" ? {} : { scope }),
        assets: assets.rows,
        liabilities: liabilities.rows,
        accounts: accounts.rows,
        holdings: holdings.rows,
        superAccounts: superAccounts.rows,
        budgets: (queryData(budgets) ?? []).map((b) => ({
            id: b.id,
            href: recordHref("budget", b.id),
            name: b.name,
            direction: b.direction as "income" | "expense",
            amount: b.amount,
            currency: b.currency,
            frequency: b.frequency as Frequency,
            nextDue: b.next_due,
        })),
        goals: (queryData(goals) ?? []).map((g) => ({
            id: g.id,
            href: recordHref("goal", g.id),
            name: g.name,
            currency: g.currency,
            targetAmount: g.target_amount,
            savedAmount: g.saved_amount,
            targetDate: g.target_date,
        })),
        trades: (queryData(trades) ?? []).map((t) => ({
            id: t.id,
            ...holdingContext(t.holding_id),
            side: t.side as "buy" | "sell",
            units: t.units,
            price: t.price,
            fees: t.fees,
            date: t.date,
        })),
        dividends: (queryData(dividends) ?? []).map((d) => ({
            id: d.id,
            ...holdingContext(d.holding_id),
            amount: d.amount,
            franking: d.franking,
            withheld: d.withheld,
            date: d.date,
        })),
        superContributions: (queryData(contributions) ?? []).map((c) => {
            const a = portfolio.superAccounts.find(
                (a) => a.id === c.account_id,
            );
            return {
                id: c.id,
                accountId: c.account_id,
                links: { super: recordLink("super", c.account_id) },
                accountName: a?.name ?? "Superannuation",
                currency: a?.currency ?? "UNKNOWN",
                type: c.type as "employer" | "salary-sacrifice" | "personal",
                amount: c.amount,
                tax: c.tax,
                date: c.date,
            };
        }),
        liabilityPayments: (queryData(payments) ?? []).map((p) => {
            const l = portfolio.allLiabilities.find(
                (l) => l.id === p.liability_id,
            );
            return {
                id: p.id,
                liabilityId: p.liability_id,
                links: { liability: recordLink("liability", p.liability_id) },
                liabilityName: l?.name ?? "Liability",
                currency: l?.currency ?? "UNKNOWN",
                principal: p.principal,
                interest: p.interest,
                fees: p.fees,
                date: p.date,
            };
        }),
        valuations: (queryData(valuations) ?? []).map((v) => {
            const a = portfolio.allAssets.find(
                (a) => a.id === v.asset_id && a.kind === v.kind,
            );
            return {
                id: v.id,
                assetId: v.asset_id,
                links: {
                    asset: recordLink(
                        v.kind === "other"
                            ? "asset"
                            : (v.kind as "property" | "vehicle"),
                        v.asset_id,
                    ),
                },
                assetName: a?.name ?? "Asset",
                currency: a?.currency ?? "UNKNOWN",
                kind: v.kind as Asset["kind"],
                value: v.value,
                date: v.date,
            };
        }),
        snapshots: (queryData(snapshots) ?? []).map((s) => ({
            captureKind: s.capture_kind as "manual" | "daily" | "monthly",
            capturedAt: s.created_at,
            details: s.details ? snapshotDetailsSchema.parse(s.details) : null,
            id: s.id,
            date: s.date,
            currency: s.currency,
            assets: s.assets,
            liabilities: s.liabilities,
            super: s.super,
            excludedCurrencies: s.excluded_currencies,
            incomplete: s.incomplete,
        })),
        planning: p
            ? {
                  annualIncome: p.annual_income,
                  annualExpenses: p.annual_expenses,
                  retirementAge: p.retirement_age,
                  currentAge: p.current_age,
                  expectedReturn: p.expected_return,
                  inflation: p.inflation,
                  withdrawalRate: p.withdrawal_rate,
                  includeSuper: p.include_super,
              }
            : DEFAULT_PLANNING_SETTINGS,
        reportingCurrency: "AUD",
        summary: calculateWealthSummary(portfolio),
        pagination: {
            assets: assets.pagination,
            liabilities: liabilities.pagination,
            accounts: accounts.pagination,
            holdings: holdings.pagination,
            superAccounts: superAccounts.pagination,
            budgets: meta(budgets),
            goals: meta(goals),
            trades: meta(trades),
            dividends: meta(dividends),
            superContributions: meta(contributions),
            liabilityPayments: meta(payments),
            valuations: meta(valuations),
            snapshots: meta(snapshots),
        },
    };
}
