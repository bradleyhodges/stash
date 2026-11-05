import type { RecordLink } from "../records/links";
import type { PropertyValueResponse } from "./property-valuations";
import type { WealthReadScope } from "./scopes";
import type { WealthSnapshotDetails } from "./snapshot-schema";

/** Public financial DTOs. Amounts are decimal numbers; currency stays explicit. */
export type AssetKind = "property" | "vehicle" | "other";
export type Frequency =
    | "week"
    | "fortnight"
    | "month"
    | "two-months"
    | "quarter"
    | "year";
export type LiabilityKind =
    | "mortgage"
    | "vehicle"
    | "personal"
    | "credit"
    | "other";
export type InvestmentKind =
    | "share"
    | "etf"
    | "crypto"
    | "managed-fund"
    | "other";

export const LOAN_SYNCED_FIELDS = [
    "interestRate",
    "startBalance",
    "startDate",
    "endDate",
    "minimumPayment",
    "repaymentType",
    "rateType",
] as const;
export type LoanSyncedField = (typeof LOAN_SYNCED_FIELDS)[number];
export type LoanRepaymentType = "PRINCIPAL_AND_INTEREST" | "INTEREST_ONLY";
export type LoanRateType = "FIXED" | "VARIABLE";
/** Validated bank terms: major currency units and percentage annual rates. */
export interface BankLoanTerms {
    interestRate?: number;
    startBalance?: number;
    startDate?: string;
    endDate?: string;
    /** Suggested schedule anchor on add; not an ongoing field sync. */
    nextPaymentDate?: string;
    loanPurpose?: "OWNER_OCCUPIED" | "INVESTMENT" | "UNCONSTRAINED";
    minimumPayment?: number;
    frequency?: Frequency;
    repaymentType?: LoanRepaymentType;
    rateType?: LoanRateType;
    observedAt: string | null;
}

export interface Asset {
    href?: string;
    links?: {
        liabilities: RecordLink[];
        registration: RecordLink | null;
        insurance: RecordLink | null;
        servicing: RecordLink | null;
    };
    id: string;
    kind: AssetKind;
    name: string;
    currency: string;
    purchaseValue: number;
    currentValue: number;
    valuationDate: string | null;
    liabilityIds: string[];
    isPrimaryResidence: boolean;
    vehicle?: VehicleDetails;
    property?: PropertyDetails;
    other?: OtherAssetDetails;
    valuationSource?: "manual" | "goldapi" | "stash_pro";
    /** Authenticated application URL; photo storage paths cannot be set through asset commands. */
    coverPhotoUrl?: string | null;
}
export type VehicleAsset = Omit<Asset, "property" | "other"> &
    Required<Pick<Asset, "vehicle">>;
export type PropertyAsset = Omit<Asset, "vehicle" | "other"> &
    Required<Pick<Asset, "property">>;
export type OtherAsset = Omit<Asset, "vehicle" | "property"> &
    Required<Pick<Asset, "other">>;
export interface OtherAssetDetails {
    type: "gold" | "silver" | "platinum" | "other";
    quantityGrams: number | null;
}
/** Existing vehicle columns, distinct from values and linked finance. */
export interface VehicleDetails {
    make: string | null;
    model: string | null;
    modelYear: number | null;
    buildYear: number | null;
    colour: string | null;
    vin: string | null;
    registrationNumber: string | null;
    registrationState: string | null;
    garagingState: string | null;
    averageAnnualKms: number | null;
    addedValueAccessories: number | null;
    /** 1 = very poor; 10 = pristine, as new. */
    condition: number | null;
    registrationBudgetId: string | null;
    insuranceBudgetId: string | null;
    servicingBudgetId: string | null;
    image: string | null;
}
export interface PropertyDetails {
    countryCode?: string | null;
    automaticValuation?: boolean;
    valuationSync?: {
        lastCheckedAt: string | null;
        nextCheckAt: string | null;
        lastErrorCode: string | null;
        estimate: PropertyValueResponse | null;
    };
    addressLine1: string | null;
    addressLine2: string | null;
    addressCity: string | null;
    addressState: string | null;
    addressPostcode: string | null;
    moveInDate: string | null;
    moveOutDate: string | null;
    realestatePropertyId: string | null;
}
export interface Liability {
    href?: string;
    links?: { account: RecordLink | null };
    id: string;
    name: string;
    type: LiabilityKind;
    currency: string;
    startBalance: number;
    currentBalance: number;
    interestRate: number;
    startDate?: string | null;
    endDate?: string | null;
    repaymentType?: LoanRepaymentType | null;
    rateType?: LoanRateType | null;
    syncedFields?: LoanSyncedField[];
    bankLoanTerms?: BankLoanTerms | null;
    minimumPayment: number;
    /** Null or omitted preserves a legacy fixed repayment until the card is edited. */
    creditMinimumPercentage?: number | null;
    /** Null disables the monthly dollar floor. */
    creditMinimumFloor?: number | null;
    /** Omitted by older clients; null clears the schedule anchor. */
    nextPaymentDate?: string | null;
    frequency: Frequency;
    linkedAccountId: string | null;
    balanceSource: "manual" | "bank";
    effectiveBalance: number | null;
    bankObservedAt: string | null;
    bankFreshness: string | null;
    /** Cached institution logo from the linked bank account; absent on older responses. */
    bankLogo?: string | null;
}
export interface BankAccount {
    href?: string;
    id: string;
    name: string;
    /** User label, separate from the provider's name; absent on older responses. */
    nickname?: string | null;
    bankName?: string;
    type: string;
    currency: string;
    number: string | null;
    balance: number | null;
    institution: string | null;
    institutionLogo?: string | null;
    freshness: string | null;
    observedAt: string | null;
    loanTerms?: BankLoanTerms | null;
}
export interface Budget {
    href?: string;
    id: string;
    name: string;
    direction: "income" | "expense";
    amount: number;
    currency: string;
    frequency: Frequency;
    nextDue: string;
    additionalDates?: string[];
    excludedDates?: string[];
}
export interface Holding {
    href?: string;
    id: string;
    symbol: string;
    name: string;
    type: InvestmentKind;
    currency: string;
    units: number;
    currentPrice: number;
    priceDate: string | null;
    priceSource?: "manual" | "stash_pro";
    priceObservedAt?: string | null;
    priceFxDate?: string | null;
}
export interface Trade {
    links?: { holding: RecordLink };
    id: string;
    holdingId: string;
    holdingName: string;
    currency: string;
    side: "buy" | "sell";
    units: number;
    price: number;
    fees: number;
    date: string;
}
export interface Dividend {
    links?: { holding: RecordLink };
    id: string;
    holdingId: string;
    holdingName: string;
    currency: string;
    amount: number;
    franking: number;
    withheld: number;
    date: string;
}
export interface LiabilityPayment {
    links?: { liability: RecordLink };
    id: string;
    liabilityId: string;
    liabilityName: string;
    currency: string;
    principal: number;
    interest: number;
    fees: number;
    date: string;
}
export interface Valuation {
    links?: { asset: RecordLink };
    id: string;
    assetId: string;
    assetName: string;
    currency: string;
    kind: AssetKind;
    value: number;
    date: string;
}
export interface SuperAccount {
    href?: string;
    id: string;
    name: string;
    currency: string;
    balance: number;
    balanceDate: string;
}
export interface SuperContribution {
    links?: { super: RecordLink };
    id: string;
    accountId: string;
    accountName: string;
    currency: string;
    type: "employer" | "salary-sacrifice" | "personal";
    amount: number;
    tax: number;
    date: string;
}
export interface Goal {
    href?: string;
    id: string;
    name: string;
    currency: string;
    targetAmount: number;
    savedAmount: number;
    targetDate: string | null;
}
export interface Snapshot {
    captureKind?: "manual" | "daily" | "monthly";
    capturedAt?: string;
    details?: WealthSnapshotDetails | null;
    id: string;
    date: string;
    currency: string;
    assets: number;
    liabilities: number;
    super: number;
    excludedCurrencies: string[];
    incomplete: boolean;
}
export interface PlanningSettings {
    /** Legacy requests without a denomination remain AUD; new forms submit it explicitly. */
    currency?: string;
    annualIncome: number;
    annualExpenses: number;
    retirementAge: number;
    currentAge: number;
    expectedReturn: number;
    inflation: number;
    withdrawalRate: number;
    includeSuper: boolean;
}
export const DEFAULT_PLANNING_SETTINGS: PlanningSettings = {
    currency: "AUD",
    annualIncome: 0,
    annualExpenses: 0,
    retirementAge: 60,
    currentAge: 30,
    expectedReturn: 7,
    inflation: 2.5,
    withdrawalRate: 4,
    includeSuper: false,
};
export type WealthCollection =
    | "assets"
    | "liabilities"
    | "accounts"
    | "budgets"
    | "holdings"
    | "trades"
    | "dividends"
    | "superAccounts"
    | "superContributions"
    | "goals"
    | "snapshots"
    | "liabilityPayments"
    | "valuations";
export interface WealthSummary {
    /** Reporting-currency totals across all active records, independent of pagination. */
    assets: number;
    liabilities: number;
    super: number;
    netWorth: number;
    investable: number;
    excludedCurrencies: string[];
    incomplete: boolean;
    missingBalances: number;
}
export interface WealthState {
    /** Scoped reads leave unrelated collections empty and planning at its defaults. */
    scope?: WealthReadScope;
    assets: Asset[];
    liabilities: Liability[];
    accounts: BankAccount[];
    budgets: Budget[];
    holdings: Holding[];
    trades: Trade[];
    dividends: Dividend[];
    superAccounts: SuperAccount[];
    superContributions: SuperContribution[];
    goals: Goal[];
    snapshots: Snapshot[];
    liabilityPayments: LiabilityPayment[];
    valuations: Valuation[];
    planning: PlanningSettings;
    reportingCurrency: string;
    summary: WealthSummary;
    /** Each collection is paged independently by GET ?page=1&limit=100. */
    pagination: Record<
        WealthCollection,
        { page: number; limit: number; total: number; hasMore: boolean }
    >;
}

/** Omitted details are preserved on update; explicit null clears an optional field. */
export type AssetInput = Omit<
    Asset,
    | "id"
    | "href"
    | "links"
    | "liabilityIds"
    | "vehicle"
    | "property"
    | "coverPhotoUrl"
    | "valuationSource"
> & {
    vehicle?: Partial<VehicleDetails>;
    property?: Partial<Omit<PropertyDetails, "valuationSync">>;
};
export type LiabilityInput = Omit<
    Liability,
    | "id"
    | "href"
    | "links"
    | "effectiveBalance"
    | "bankObservedAt"
    | "bankFreshness"
    | "bankLogo"
    | "bankLoanTerms"
>;
export type BudgetInput = Omit<Budget, "id" | "href"> & {
    showInBillsCalendar?: boolean;
    notifyUpcomingPayments?: boolean;
};
export type GoalInput = Omit<Goal, "id" | "href">;
export type FinanceInput =
    | { mode: "outright" }
    | { mode: "existing"; liabilityIds: string[] }
    | { mode: "new"; liability: LiabilityInput };
/** Every mutation has a caller-generated UUID key; retries must reuse the same key/body. */
export type WealthCommand = { requestId: string } & (
    | { action: "account.nickname"; id: string; nickname: string | null }
    | { action: "asset.create"; asset: AssetInput; finance: FinanceInput }
    | {
          action: "asset.update";
          id: string;
          asset: AssetInput;
          liabilityIds: string[];
      }
    | { action: "asset.archive"; id: string; kind: AssetKind }
    | {
          action: "asset.value";
          id: string;
          kind: AssetKind;
          value: number;
          date: string;
      }
    | { action: "liability.create"; liability: LiabilityInput }
    | { action: "liability.update"; id: string; liability: LiabilityInput }
    | { action: "liability.archive"; id: string }
    | {
          action: "liability.payment";
          id: string;
          principal: number;
          interest: number;
          fees: number;
          date: string;
      }
    | { action: "budget.create"; budget: BudgetInput }
    | { action: "budget.update"; id: string; budget: BudgetInput }
    | { action: "budget.archive"; id: string }
    | {
          action: "investment.trade";
          holdingId?: string;
          symbol: string;
          name: string;
          type: InvestmentKind;
          currency: string;
          side: "buy" | "sell";
          units: number;
          price: number;
          fees: number;
          date: string;
      }
    | { action: "investment.price"; id: string; price: number; date: string }
    | {
          action: "investment.pricing";
          id: string;
          source: "manual" | "stash_pro";
      }
    | {
          action: "investment.dividend";
          holdingId: string;
          amount: number;
          franking: number;
          withheld: number;
          date: string;
      }
    | { action: "super.create"; account: Omit<SuperAccount, "id" | "href"> }
    | {
          action: "super.update";
          id: string;
          account: Omit<SuperAccount, "id" | "href">;
      }
    | {
          action: "super.contribution";
          accountId: string;
          type: SuperContribution["type"];
          amount: number;
          tax: number;
          date: string;
      }
    | { action: "goal.create"; goal: GoalInput }
    | { action: "goal.update"; id: string; goal: GoalInput }
    | { action: "goal.archive"; id: string }
    | { action: "planning.save"; settings: PlanningSettings }
    | { action: "snapshot.create"; date: string }
);
export interface WealthResult {
    success: true;
    id?: string;
}
export interface WealthError {
    error: string;
    fieldErrors?: Record<string, string[]>;
}
