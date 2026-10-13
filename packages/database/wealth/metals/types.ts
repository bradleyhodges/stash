export const METAL_TYPES = {
    gold: "XAU",
    silver: "XAG",
    platinum: "XPT",
} as const;
export type MetalType = keyof typeof METAL_TYPES;
export type MetalSymbol = (typeof METAL_TYPES)[MetalType];

/** Provider observation, kept separate from the day the instance fetched it. */
export interface MetalQuoteInput {
    metal: MetalSymbol;
    currency: string;
    observedAt: string;
    marketOpenAt: string | null;
    exchange: string | null;
    symbol: string | null;
    pricePerGram: number;
    pricePerTroyOunce: number;
    openPrice: number | null;
    previousClosePrice: number | null;
    lowPrice: number | null;
    highPrice: number | null;
    change: number | null;
    changePercent: number | null;
    ask: number | null;
    bid: number | null;
    spread: { value: number; percentage: number } | null;
    range: { value: number; percentage: number } | null;
    pricePerUnit: Record<string, number>;
    meltPricePerGram: Record<string, number>;
    currencyInfo: Record<string, string>;
    raw: Record<string, unknown>;
}

export interface MetalPrices {
    currency: string;
    prices: Array<{
        type: MetalType;
        pricePerGram: number;
        priceDate: string;
        observedAt: string;
    }>;
}
