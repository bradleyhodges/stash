import type { Tables } from "@repo/database";
import { createContext } from "react";
import type { PricingState } from "@/app/api/events/quote/(put)";
import type {
    QuoteEventDay,
    QuotePricingSummary,
} from "@/app/utils/quote-pricing";

/**
 * Extended Quote type that includes the customer relation and parsed pricing data
 * from the JSON quote_data column
 */
export type Quote = Omit<Tables<"event">, "customer" | "venue"> & {
    /** Full customer record joined from the customer table */
    customer:
        | (Omit<Tables<"customer">, "organisation"> & {
              organisation?: Tables<"customer_organisation">;
          })
        | null
        | undefined;
    /** Parsed pricing data from quote_data.pricing.raw */
    pricing: PricingState;
    /** Stored pricing summary from quote_data.pricing */
    pricingSummary: QuotePricingSummary;
    /** Selected event coverage days from quote_data.event_days */
    quoteEventDays: QuoteEventDay[];
    /** Whether a vehicle is required (derived from vehiclePrep.vehicles > 0) */
    isVehicleRequired: boolean;
    /** Numeric ID alias for display purposes (maps to cfid) */
    numeric_id: number;
    /** Quote expiry alias for display (maps to quote_expires_at) */
    expires_at: string | null;
    /** Venue record joined from the event_venue table */
    venue: Tables<"event_venue"> | null;
};

export const QuoteContext = createContext<{
    quoteId: string | null;
    quote: Quote | null;
} | null>({
    quoteId: null,
    quote: null,
});
