import type { RecordLink } from "../records/links";

/** Income configuration uses major currency units; provider cache identities stay explicit. */
export type EmploymentType =
    | "full"
    | "casual"
    | "part"
    | "contractor"
    | "subcontractor"
    | "temp"
    | "intern"
    | "self_employed"
    | "other";
export type EmploymentStatus =
    | "employed"
    | "waiting_start"
    | "resigned"
    | "terminated"
    | "long_leave"
    | "other";
export type PayFrequency = "m" | "x2m" | "2m" | "w" | "2w" | "4w";
export type BonusFrequency =
    | "annum"
    | "month"
    | "fortnight"
    | "week"
    | "day"
    | "percent";
export type RentalFrequency =
    | "week"
    | "fortnight"
    | "month"
    | "two-months"
    | "quarter"
    | "year";
export interface EmployerInput {
    id?: string;
    legalName: string;
    abn: string | null;
    domain: string | null;
}
export interface Employer {
    href?: string;
    id: string;
    legalName: string;
    abn: string | null;
    domain: string | null;
    shared: boolean;
}
export interface EmploymentInput {
    employer: EmployerInput;
    type: EmploymentType;
    status: EmploymentStatus;
    startDate: string;
    resignDate: string | null;
    endDate: string | null;
    annualSalary: number | null;
    netPay: number | null;
    /** Optional for older clients; used to anchor the pay calendar. */
    nextPayDate?: string | null;
    currency: string;
    payFrequency: PayFrequency;
    /** Weekday convention for new settings: Monday = 0, Sunday = 6. */
    payDayOfWeek: number | null;
    payDayOfMonth: number | null;
    secondPayDayOfMonth: number | null;
    annualBonusAmount: number | null;
    annualBonusPercent: number | null;
    bonusFrequency: BonusFrequency | null;
    superPercent: number | null;
    claimTaxFreeThreshold: boolean;
    linkedAccountId: string | null;
    proRataCasualHours?: number | null;
    proRataCasualUnit?: "hour" | "day" | null;
    proRataCasualPeriod?: "week" | "fortnight" | "month" | null;
    salarySacrificeAmount?: number | null;
    salarySacrificeFrequency?: PayFrequency | null;
    voluntarySuperAmount?: number | null;
}
export interface Employment extends Omit<EmploymentInput, "employer"> {
    links?: { account: RecordLink | null; employer: RecordLink | null };
    href?: string;
    id: string;
    employerId: string | null;
    employerName: string | null;
    employer: Employer | null;
}
export interface RentalInput {
    name: string;
    propertyId: string;
    amount: number;
    currency: string;
    frequency: RentalFrequency;
    startDate: string;
    endDate: string | null;
    nextDue: string;
    linkedAccountId: string | null;
    /** One source prevents counting a Stripe payment and its bank payout twice. */
    paymentProvider?: "bank" | "stripe";
    /** Includes advance rent without moving the first scheduled due date. */
    paymentStartDate?: string;
}
export interface RentalIncome extends RentalInput {
    links?: { account: RecordLink | null; property: RecordLink };
    href?: string;
    id: string;
    propertyName: string;
}
export type IncomeTarget =
    | { type: "employment"; id: string }
    | { type: "rental"; id: string }
    | { type: "transfer" }
    | { type: "ignore" };
export type IncomeSource =
    | {
          provider: "bank";
          connectionId: string;
          accountId: string;
          transactionId: string;
      }
    | { provider: "stripe"; connectionId: string; transactionId: string };
export interface IncomeRuleInput {
    name: string;
    provider: "bank" | "stripe";
    field: "description" | "customerId" | "metadata";
    metadataKey: string | null;
    match: "exact" | "contains";
    pattern: string;
    connectionId: string | null;
    accountId: string | null;
    target: Exclude<IncomeTarget, { type: "ignore" }>;
    enabled: boolean;
}
export interface IncomeRule extends IncomeRuleInput {
    links?: {
        account: RecordLink | null;
        stripe: RecordLink | null;
        stripeConnections?: RecordLink[];
        target: RecordLink | null;
    };
    id: string;
}
export type IncomeClassification =
    | "manual"
    | "automatic"
    | "ambiguous"
    | "unassigned"
    | "ignored"
    | "transfer";
export interface IncomeReceipt {
    /** Original charge date for a linked Stripe refund or dispute. */
    relatedPaymentDate?: string;
    /** Refunds and restorations retain this marker even when their signed amount is positive. */
    isReversal?: boolean;
    links?: {
        account: RecordLink | null;
        stripe: RecordLink | null;
        target: RecordLink | null;
    };
    source: IncomeSource;
    accountName: string;
    accountLogo?: string | null;
    date: string;
    description: string;
    customerId: string | null;
    metadata: Record<string, string>;
    currency: string;
    amount: number | null;
    fee: number | null;
    net: number | null;
    kind: "income" | "refund" | "fee";
    observedAt: string;
    classification: IncomeClassification;
    target: IncomeTarget | null;
    targetName: string | null;
    matchingRuleIds: string[];
}
export interface StripeConnection {
    href?: string;
    id: string;
    remoteId: string;
    name: string;
    livemode: boolean;
    disabledAt: string | null;
    lastSuccessAt: string | null;
    lastErrorCode: string | null;
    failureCount: number;
    nextSyncAt: string;
    syncing: boolean;
}
export interface IncomePage {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
}
export interface IncomeState {
    employments: Employment[];
    employers: Employer[];
    rentals: RentalIncome[];
    rules: IncomeRule[];
    accounts: {
        id: string;
        href?: string;
        connectionId: string;
        name: string;
        institutionName?: string | null;
        institutionLogo?: string | null;
        currency: string;
    }[];
    properties: { id: string; href?: string; name: string; currency: string }[];
    stripeConnections: StripeConnection[];
    preferences: {
        startOfWeek: number;
        stripeAvailable: boolean;
        stripeEnabled: boolean;
        stripeHasKey: boolean;
    };
    /** Selected destinations referenced by the current config pages; merge with paged choices. */
    references: {
        employments: Employment[];
        employers: Employer[];
        rentals: RentalIncome[];
        accounts: {
            id: string;
            href?: string;
            connectionId: string;
            name: string;
            institutionLogo?: string | null;
            currency: string;
        }[];
        properties: {
            id: string;
            href?: string;
            name: string;
            currency: string;
        }[];
        stripeConnections: StripeConnection[];
    };
    pagination: Record<
        | "employments"
        | "employers"
        | "rentals"
        | "rules"
        | "accounts"
        | "properties"
        | "stripeConnections",
        IncomePage
    >;
}
export interface IncomeCurrencyTotal {
    currency: string;
    received: number;
    refunds: number;
    fees: number;
    net: number;
    count: number;
    unassigned: number;
    ambiguous: number;
    unavailable: number;
}
export interface IncomeReceipts {
    receipts: IncomeReceipt[];
    pagination: IncomePage;
    /** Totals cover the complete date/currency/provider filter, independent of pagination. */
    totals: IncomeCurrencyTotal[];
    filter: {
        from: string;
        to: string;
        currency: string | null;
        provider: "bank" | "stripe";
        mode: "live" | "test";
    };
}
/** Caller-generated request IDs make every mutation retry-safe. */
export type IncomeCommand = { requestId: string } & (
    | { action: "employment.create"; employment: EmploymentInput }
    | { action: "employment.update"; id: string; employment: EmploymentInput }
    | { action: "employment.archive"; id: string }
    | { action: "rental.create"; rental: RentalInput }
    | { action: "rental.update"; id: string; rental: RentalInput }
    | { action: "rental.archive"; id: string }
    | { action: "rule.create"; rule: IncomeRuleInput }
    | { action: "rule.update"; id: string; rule: IncomeRuleInput }
    | { action: "rule.archive"; id: string }
    | { action: "receipt.assign"; source: IncomeSource; target: IncomeTarget }
    | { action: "receipt.clear"; source: IncomeSource }
    | { action: "preference.weekStart"; startOfWeek: number }
);
export interface IncomeResult {
    success: true;
    id?: string;
}
export interface IncomeError {
    error: string;
    fieldErrors?: Record<string, string[]>;
}
