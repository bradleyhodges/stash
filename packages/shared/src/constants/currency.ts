import { codes } from "currency-codes-ts";

import type { CurrencyCode } from "../types/currency";

export const CURRENCIES = codes();

export const SUPPORTED_CURRENCY_CODES: CurrencyCode[] = ["AUD", "NZD", "USD"];

export const SUPPORTED_CURRENCIES: { code: CurrencyCode; name: string }[] = [
    { code: "AUD", name: "Australian Dollar" },
    { code: "NZD", name: "New Zealand Dollar" },
    { code: "USD", name: "US Dollar" },
];
