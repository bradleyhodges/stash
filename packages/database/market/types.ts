/** Provider decimal text never passes through JavaScript floating-point arithmetic. */
export const FX_CURRENCIES = [
    "AUD",
    "NZD",
    "CAD",
    "GBP",
    "EUR",
    "DKK",
    "NOK",
    "PLN",
    "SEK",
    "BRL",
] as const;
export type FxCurrency = (typeof FX_CURRENCIES)[number];
export type MarketObservation =
    | {
          kind: "fx";
          base: "USD";
          rows: {
              date: string;
              asOf: string;
              rates: Record<FxCurrency, string | null>;
          }[];
      }
    | {
          kind: "crypto";
          symbol: "BTC" | "ETH";
          currency: "USD";
          unit: "coin";
          price: string;
          asOf: string;
      }
    | {
          kind: "metal";
          symbol: "XAU" | "XAG" | "XPT" | "XPD";
          currency: "USD";
          unit: "troy_ounce";
          price: string;
          asOf: string;
      };
