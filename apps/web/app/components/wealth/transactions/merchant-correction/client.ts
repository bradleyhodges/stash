"use client";

import {
    MERCHANT_CORRECTION_PATH,
    type MerchantCorrectionCommand,
} from "@/lib/transactions/merchant-correction";

/** Carries the response status without including request or transaction data. */
export class MerchantCorrectionRequestError extends Error {
    constructor(
        message: string,
        public readonly status: number,
    ) {
        super(message);
        this.name = "MerchantCorrectionRequestError";
    }
}

/** Sends a private correction command through the local instance. */
export const requestMerchantCorrection = async <T>(
    token: string | null | undefined,
    command: MerchantCorrectionCommand,
    signal?: AbortSignal,
): Promise<T> => {
    const response = await fetch(MERCHANT_CORRECTION_PATH, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-portal-csrf-token": token ?? "",
        },
        body: JSON.stringify(command),
        cache: "no-store",
        signal,
    });

    if (response.ok) return (await response.json()) as T;
    const result: unknown = await response.json().catch(() => null);

    const message =
        result &&
        typeof result === "object" &&
        "error" in result &&
        typeof result.error === "string"
            ? result.error
            : "Merchant matching is temporarily unavailable. Try again.";

    throw new MerchantCorrectionRequestError(message, response.status);
};
