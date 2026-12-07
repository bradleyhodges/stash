import "server-only";

import { toPublicId } from "@repo/shared/records/identifiers";
import { recordHref, recordLink } from "@repo/shared/records/links";
import { propertyValueResponseSchema } from "@repo/shared/wealth/property-valuations";
import { wealthPaginationSchema } from "@repo/shared/wealth/schemas";
import type { WealthReadScope } from "@repo/shared/wealth/scopes";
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
} from "@repo/shared/wealth/types";
import { queryRecordResult, queryResult, sql } from "../drizzle/query";
import { readReportingCurrency } from "../instance-config/currency";
import {
    collectRows,
    DomainError,
    pageRows,
    queryData,
    queryTimeout,
} from "../query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import { readBankAccounts } from "./accounts";
import { creditCardMinimum } from "./credit-card-minimum";
import { resolveLoanTerms } from "./loan-terms";
import type {
    HoldingRow,
    LiabilityRow,
    OtherAssetRow,
    PropertyRow,
    SuperAccountRow,
    VehicleRow,
} from "./rows";
import { snapshotDetailsSchema } from "./snapshot-details";
import { calculateWealthSummary } from "./summary";

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 100;

type Portfolio = {
    assets: Asset[];
    allAssets: Asset[];
    liabilities: Liability[];
    allLiabilities: LiabilityRow[];
    accounts: BankAccount[];
    holdings: Holding[];
    superAccounts: {
        id: string;
        href: string;
        name: string;
        currency: string;
        balance: number;
        balanceDate: string;
    }[];
};

const defined = (value: string | null): value is string => value !== null;

/** Shape persisted property details and normalize timestamps for the public UTC contract. */
export const propertyAsset = (row: PropertyRow): Asset => {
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
            countryCode: row.country_code ?? null,
            automaticValuation: row.automatic_valuation ?? false,
            valuationSync: {
                lastCheckedAt: row.valuation_last_checked_at
                    ? new Date(row.valuation_last_checked_at).toISOString()
                    : null,
                nextCheckAt: row.valuation_next_check_at
                    ? new Date(row.valuation_next_check_at).toISOString()
                    : null,
                lastErrorCode: row.valuation_last_error_code ?? null,
                estimate: row.valuation_estimate
                    ? propertyValueResponseSchema.parse(row.valuation_estimate)
                    : null,
            },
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
};
/** Shapes persisted vehicle details and linked expense references for the public asset. */
export const vehicleAsset = (row: VehicleRow): Asset => {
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
};
/** Shapes an owned asset with its stored metal quantity and valuation metadata. */
export const otherAsset = (row: OtherAssetRow): Asset => {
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
        valuationSource: row.metal_price_id
            ? (row.metal_provider ?? "goldapi")
            : "manual",
    };
};
/** Combines saved liability terms with eligible linked bank observations. */
export const liabilityDto = (
    row: LiabilityRow,
    accounts: BankAccount[],
): Liability => {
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
};
/** Complete bounded portfolio inputs are shared by the dashboard and daily snapshots. */
export const readPortfolio = async (
    userId: string,
    db: DatabaseClient,
    { includeVehicleImages = true }: { includeVehicleImages?: boolean } = {},
): Promise<Portfolio> => {
    const [properties, vehicles, others, debts, accounts, holdings, supers] =
        await Promise.all([
            collectRows((a, b) =>
                queryResult<PropertyRow>(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."deleted_at", t."loan1_linked_liability", t."loan2_linked_liability", t."loan3_linked_liability", t."loan4_linked_liability", t."name", t."currency", t."wealth_purchase_value", t."purchase_value", t."wealth_current_value", t."current_value", t."valuation_date", t."is_primary_residence", t."cover_photo_path", t."address_line_1", t."address_line_2", t."address_city", t."address_state", t."address_postcode", t."move_in_date", t."move_out_date", t."au_realestate_property_id", t."country_code", t."automatic_valuation", t."valuation_last_checked_at", t."valuation_next_check_at", t."valuation_last_error_code", t."valuation_estimate" from stash."property" t  where t."user" = ${userId} order by t."id" desc limit ${b - a + 1} offset ${a}) q`,
                    queryTimeout(),
                ),
            ),
            includeVehicleImages
                ? collectRows((a, b) =>
                      queryResult<
                          Pick<
                              Tables<"vehicle">,
                              | "id"
                              | "deleted_at"
                              | "loan_linked_liability"
                              | "registration_linked_budget"
                              | "insurance_linked_budget"
                              | "servicing_linked_budget"
                              | "name"
                              | "currency"
                              | "wealth_purchase_value"
                              | "purchase_value"
                              | "wealth_current_value"
                              | "current_value"
                              | "valuation_date"
                              | "make"
                              | "model"
                              | "model_year"
                              | "build_year"
                              | "colour"
                              | "vin"
                              | "registration_number"
                              | "registration_state"
                              | "garaging_state"
                              | "average_annual_kms"
                              | "added_value_accessories"
                              | "condition"
                              | "image"
                          >
                      >(
                          db,
                          sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."deleted_at", t."loan_linked_liability", t."registration_linked_budget", t."insurance_linked_budget", t."servicing_linked_budget", t."name", t."currency", t."wealth_purchase_value", t."purchase_value", t."wealth_current_value", t."current_value", t."valuation_date", t."make", t."model", t."model_year", t."build_year", t."colour", t."vin", t."registration_number", t."registration_state", t."garaging_state", t."average_annual_kms", t."added_value_accessories", t."condition", t."image" from stash."vehicle" t  where t."user" = ${userId} order by t."id" desc limit ${b - a + 1} offset ${a}) q`,
                          queryTimeout(),
                      ),
                  )
                : collectRows((a, b) =>
                      queryResult<
                          Pick<
                              Tables<"vehicle">,
                              | "id"
                              | "deleted_at"
                              | "loan_linked_liability"
                              | "registration_linked_budget"
                              | "insurance_linked_budget"
                              | "servicing_linked_budget"
                              | "name"
                              | "currency"
                              | "wealth_purchase_value"
                              | "purchase_value"
                              | "wealth_current_value"
                              | "current_value"
                              | "valuation_date"
                              | "make"
                              | "model"
                              | "model_year"
                              | "build_year"
                              | "colour"
                              | "vin"
                              | "registration_number"
                              | "registration_state"
                              | "garaging_state"
                              | "average_annual_kms"
                              | "added_value_accessories"
                              | "condition"
                          >
                      >(
                          db,
                          sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."deleted_at", t."loan_linked_liability", t."registration_linked_budget", t."insurance_linked_budget", t."servicing_linked_budget", t."name", t."currency", t."wealth_purchase_value", t."purchase_value", t."wealth_current_value", t."current_value", t."valuation_date", t."make", t."model", t."model_year", t."build_year", t."colour", t."vin", t."registration_number", t."registration_state", t."garaging_state", t."average_annual_kms", t."added_value_accessories", t."condition" from stash."vehicle" t  where t."user" = ${userId} order by t."id" desc limit ${b - a + 1} offset ${a}) q`,
                          queryTimeout(),
                      ),
                  ).then((rows) =>
                      rows.map((row) => ({ ...row, image: null })),
                  ),
            collectRows((a, b) =>
                queryResult<
                    Pick<
                        Tables<"other_asset">,
                        | "id"
                        | "deleted_at"
                        | "linked_liability"
                        | "name"
                        | "currency"
                        | "purchase_value"
                        | "current_value"
                        | "valuation_date"
                        | "asset_type"
                        | "quantity_grams"
                        | "metal_price_id"
                    >
                >(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."deleted_at", t."linked_liability", t."name", t."currency", t."purchase_value", t."current_value", t."valuation_date", t."asset_type", t."quantity_grams", t."metal_price_id", p.provider as metal_provider from stash."other_asset" t left join stash.precious_metal_price p on p.id=t.metal_price_id where t."user" = ${userId} order by t."id" desc limit ${b - a + 1} offset ${a}) q`,
                    queryTimeout(),
                ),
            ),
            collectRows((a, b) =>
                queryResult<
                    Pick<
                        Tables<"liability">,
                        | "id"
                        | "deleted_at"
                        | "name"
                        | "linked_account"
                        | "current_balance"
                        | "start_balance"
                        | "credit_minimum_percentage"
                        | "wealth_type"
                        | "type"
                        | "synced_fields"
                        | "currency"
                        | "wealth_start_balance"
                        | "wealth_interest_rate"
                        | "interest_rate_annum"
                        | "start_date"
                        | "end_date"
                        | "repayment_type"
                        | "rate_type"
                        | "next_payment_date"
                        | "wealth_minimum_payment"
                        | "min_payment_amount"
                        | "credit_minimum_floor"
                        | "wealth_frequency"
                        | "min_payment_freq"
                        | "balance_source"
                    >
                >(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."deleted_at", t."name", t."linked_account", t."current_balance", t."start_balance", t."credit_minimum_percentage", t."wealth_type", t."type", t."synced_fields", t."currency", t."wealth_start_balance", t."wealth_interest_rate", t."interest_rate_annum", t."start_date", t."end_date", t."repayment_type", t."rate_type", t."next_payment_date", t."wealth_minimum_payment", t."min_payment_amount", t."credit_minimum_floor", t."wealth_frequency", t."min_payment_freq", t."balance_source" from stash."liability" t  where t."user" = ${userId} order by t."id" desc limit ${b - a + 1} offset ${a}) q`,
                    queryTimeout(),
                ),
            ),
            readBankAccounts(userId, db),
            collectRows((a, b) =>
                queryResult<
                    Pick<
                        Tables<"holding">,
                        | "id"
                        | "symbol"
                        | "name"
                        | "type"
                        | "currency"
                        | "units"
                        | "current_price"
                        | "price_date"
                    >
                >(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."symbol", t."name", t."type", t."currency", t."units", t."current_price", t."price_date", t.price_source,t.price_observed_at,t.price_fx_date from stash."holding" t where t."user" = ${userId} order by t."id" desc limit ${b - a + 1} offset ${a}) q`,
                    queryTimeout(),
                ),
            ),
            collectRows((a, b) =>
                queryResult<
                    Pick<
                        Tables<"super_account">,
                        "id" | "name" | "currency" | "balance" | "balance_date"
                    >
                >(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."currency", t."balance", t."balance_date" from stash."super_account" t  where t."user" = ${userId} order by t."id" desc limit ${b - a + 1} offset ${a}) q`,
                    queryTimeout(),
                ),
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
};
/** Shapes complete portfolio inputs and keeps archived rows available to historical views. */
export const portfolioFromRows = (
    properties: PropertyRow[],
    vehicles: VehicleRow[],
    others: OtherAssetRow[],
    debts: LiabilityRow[],
    accounts: BankAccount[],
    holdings: HoldingRow[],
    supers: SuperAccountRow[],
): Portfolio => {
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
        priceSource: h.price_source ?? "manual",
        priceObservedAt: h.price_observed_at ?? null,
        priceFxDate: h.price_fx_date ?? null,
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
};

/** Scoped reads preserve complete portfolio totals and omit unrelated supporting queries. */
export const readWealth = async (
    userId: string,
    page: number = DEFAULT_PAGE,
    limit: number = DEFAULT_PAGE_SIZE,
    scope: WealthReadScope = "all",
): Promise<WealthState> => {
    // Apply the API bounds before using pagination in SQL or array slices.
    if (
        !Number.isSafeInteger(page) ||
        !Number.isSafeInteger(limit) ||
        !wealthPaginationSchema.safeParse({ page, limit }).success
    )
        throw new DomainError("Wealth pagination is invalid", 400);

    const db = await createDatabaseClient();
    const reportingCurrency = await readReportingCurrency(db);
    const from = (page - 1) * limit;
    const to = page * limit - 1;
    const emptyCollection: { data: never[]; count: number; error: null } = {
        data: [],
        count: 0,
        error: null,
    };

    // Summary totals still need the full portfolio when a scoped page omits supporting collections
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
            ? queryResult<
                  Pick<
                      Tables<"budget">,
                      | "id"
                      | "name"
                      | "direction"
                      | "amount"
                      | "currency"
                      | "frequency"
                      | "next_due"
                      | "additional_dates"
                      | "excluded_dates"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."budget" t  where t."user" = ${userId} and t."deleted_at" is null) as count from (select t."id", t."name", t."direction", t."amount", t."currency", t."frequency", t."next_due", t."additional_dates", t."excluded_dates" from stash."budget" t  where t."user" = ${userId} and t."deleted_at" is null order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                  queryTimeout(),
              )
            : emptyCollection,
        scope === "all" || scope === "goals"
            ? queryResult<
                  Pick<
                      Tables<"wealth_goal">,
                      | "id"
                      | "name"
                      | "currency"
                      | "target_amount"
                      | "saved_amount"
                      | "target_date"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."wealth_goal" t  where t."user" = ${userId} and t."deleted_at" is null) as count from (select t."id", t."name", t."currency", t."target_amount", t."saved_amount", t."target_date" from stash."wealth_goal" t  where t."user" = ${userId} and t."deleted_at" is null order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                  queryTimeout(),
              )
            : emptyCollection,
        scope === "all" || scope === "investments"
            ? queryResult<
                  Pick<
                      Tables<"trade">,
                      | "id"
                      | "holding_id"
                      | "side"
                      | "units"
                      | "price"
                      | "fees"
                      | "date"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."trade" t  where t."user" = ${userId}) as count from (select t."id", t."holding_id", t."side", t."units", t."price", t."fees", t."date" from stash."trade" t  where t."user" = ${userId} order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                  queryTimeout(),
              )
            : emptyCollection,
        scope === "all" || scope === "investments"
            ? queryResult<
                  Pick<
                      Tables<"dividend">,
                      | "id"
                      | "holding_id"
                      | "amount"
                      | "franking"
                      | "withheld"
                      | "date"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."dividend" t  where t."user" = ${userId}) as count from (select t."id", t."holding_id", t."amount", t."franking", t."withheld", t."date" from stash."dividend" t  where t."user" = ${userId} order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                  queryTimeout(),
              )
            : emptyCollection,
        scope === "all" || scope === "super"
            ? queryResult<
                  Pick<
                      Tables<"super_contribution">,
                      "id" | "account_id" | "type" | "amount" | "tax" | "date"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."super_contribution" t  where t."user" = ${userId}) as count from (select t."id", t."account_id", t."type", t."amount", t."tax", t."date" from stash."super_contribution" t  where t."user" = ${userId} order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                  queryTimeout(),
              )
            : emptyCollection,
        scope === "all" || scope === "history"
            ? queryResult<
                  Pick<
                      Tables<"liability_payment">,
                      | "id"
                      | "liability_id"
                      | "principal"
                      | "interest"
                      | "fees"
                      | "date"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."liability_payment" t  where t."user" = ${userId}) as count from (select t."id", t."liability_id", t."principal", t."interest", t."fees", t."date" from stash."liability_payment" t  where t."user" = ${userId} order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                  queryTimeout(),
              )
            : emptyCollection,
        scope === "all" || scope === "history"
            ? queryResult<
                  Pick<
                      Tables<"asset_valuation">,
                      "id" | "asset_id" | "kind" | "value" | "date"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."asset_valuation" t  where t."user" = ${userId}) as count from (select t."id", t."asset_id", t."kind", t."value", t."date" from stash."asset_valuation" t  where t."user" = ${userId} order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                  queryTimeout(),
              )
            : emptyCollection,
        scope === "all" || scope === "overview" || scope === "history"
            ? queryResult<
                  Pick<
                      Tables<"wealth_snapshot">,
                      | "capture_kind"
                      | "created_at"
                      | "details"
                      | "id"
                      | "date"
                      | "currency"
                      | "assets"
                      | "liabilities"
                      | "super"
                      | "excluded_currencies"
                      | "incomplete"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."wealth_snapshot" t  where t."user" = ${userId}) as count from (select t."capture_kind", t."created_at", t."details", t."id", t."date", t."currency", t."assets", t."liabilities", t."super", t."excluded_currencies", t."incomplete" from stash."wealth_snapshot" t  where t."user" = ${userId} order by t."date" desc, t."id" desc limit ${to - from + 1} offset ${from}) q`,
                  queryTimeout(),
              )
            : emptyCollection,
        scope === "all" || scope === "planning"
            ? queryRecordResult<
                  Pick<
                      Tables<"wealth_planning">,
                      | "annual_income"
                      | "annual_expenses"
                      | "retirement_age"
                      | "current_age"
                      | "expected_return"
                      | "inflation"
                      | "withdrawal_rate"
                      | "include_super"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."annual_income", t."annual_expenses", t."retirement_age", t."current_age", t."expected_return", t."inflation", t."withdrawal_rate", t."include_super" from stash."wealth_planning" t  where t."user" = ${userId} and t."currency" = ${reportingCurrency} limit ${2} offset ${0}) q`,
                  queryTimeout(),
              )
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
            additionalDates: b.additional_dates,
            excludedDates: b.excluded_dates,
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
                  currency: reportingCurrency,
                  annualIncome: p.annual_income,
                  annualExpenses: p.annual_expenses,
                  retirementAge: p.retirement_age,
                  currentAge: p.current_age,
                  expectedReturn: p.expected_return,
                  inflation: p.inflation,
                  withdrawalRate: p.withdrawal_rate,
                  includeSuper: p.include_super,
              }
            : { ...DEFAULT_PLANNING_SETTINGS, currency: reportingCurrency },
        reportingCurrency,
        summary: calculateWealthSummary(
            portfolio,
            new Date(),
            reportingCurrency,
        ),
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
};
