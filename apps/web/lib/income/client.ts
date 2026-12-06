"use client";

import { isSecureOrigin } from "@repo/shared/secure-origin.ts";
import {
    useInfiniteQuery,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";

import type {
    IncomeCommand,
    IncomeError,
    IncomeReceipts,
    IncomeState,
} from "./types";

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(url, { signal, cache: "no-store" });
    if (!response.ok) {
        const failure = (await response
            .json()
            .catch(() => null)) as IncomeError | null;
        throw new Error(
            response.status === 401
                ? "Sign in again to view your income."
                : failure?.error ||
                      "Income information is temporarily unavailable.",
        );
    }

    return response.json() as Promise<T>;
}
export function useIncome(page = 1, watchStripe = false) {
    return useQuery({
        queryKey: ["income", "config", page],
        queryFn: ({ signal }) =>
            read<IncomeState>(`/api/income?page=${page}`, signal),
        staleTime: 30_000,
        // Observe durable job progress from Stash's cache, never from Stripe.
        refetchInterval: watchStripe ? 15_000 : false,
        retry: false,
    });
}

/** Form references paginate independently from the visible configuration table. */
export function useIncomeChoices(
    state: IncomeState,
    scope: "all" | "employment" | "rental" = "all",
) {
    const pageInfo = (value: IncomeState) =>
        scope === "all"
            ? Object.values(value.pagination)
            : scope === "rental"
              ? [value.pagination.accounts, value.pagination.properties]
              : [value.pagination.accounts];
    const limit = pageInfo(state)[0].limit;
    const query = useInfiniteQuery({
        // A detail response omits unrelated collections and must not seed their shared cache.
        queryKey: ["income", "choices", scope, limit],
        queryFn: ({ signal, pageParam }) =>
            read<IncomeState>(
                `/api/income?page=${pageParam}&limit=${limit}`,
                signal,
            ),
        initialPageParam: 1,
        initialData:
            pageInfo(state)[0].page === 1
                ? { pages: [state], pageParams: [1] }
                : undefined,
        getNextPageParam: (last) =>
            pageInfo(last).some((page) => page.hasMore)
                ? pageInfo(last)[0].page + 1
                : undefined,
        staleTime: 30_000,
        retry: false,
    });
    const pages = [...(query.data?.pages ?? []), state];
    const merge = <T extends { id: string }>(
        pick: (page: IncomeState["references"]) => T[],
    ) => [
        ...new Map(
            pages
                .flatMap((page) => [...pick(page), ...pick(page.references)])
                .map((row) => [row.id, row]),
        ).values(),
    ];

    return {
        state: {
            ...state,
            employments: merge((page) => page.employments),
            employers: merge((page) => page.employers),
            rentals: merge((page) => page.rentals),
            accounts: [
                ...new Map(
                    pages
                        .flatMap((page) => [
                            ...page.accounts,
                            ...page.references.accounts,
                        ])
                        .map((row) => [`${row.connectionId}:${row.id}`, row]),
                ).values(),
            ],
            properties: merge((page) => page.properties),
            stripeConnections: merge((page) => page.stripeConnections),
        },
        hasMore: query.hasNextPage ?? true,
        pending: query.isFetching,
        error: query.error,
        load: () => void query.fetchNextPage(),
    };
}
export function useIncomeReceipts(
    from: string,
    to: string,
    provider: "bank" | "stripe",
    page = 1,
    mode: "live" | "test" = "live",
    bankView: "receipts" | "debits" = "receipts",
) {
    return useQuery({
        queryKey: [
            "income",
            "receipts",
            from,
            to,
            provider,
            page,
            mode,
            bankView,
        ],
        queryFn: ({ signal }) =>
            read<IncomeReceipts>(
                `/api/income?view=receipts&from=${from}&to=${to}&provider=${provider}&mode=${mode}&bankView=${bankView}&page=${page}&limit=50`,
                signal,
            ),
        staleTime: 30_000,
        retry: false,
    });
}
export type StripeCommand =
    | { action: "connect"; key?: string }
    | { action: "sync" | "disconnect"; connectionId: string };

/** Post a mutation with the browser's CSRF token and report its actionable error. */
const postCommand = async (
    url: string,
    command: object,
    csrfToken: string,
): Promise<Response> => {
    const response = await fetch(url, {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        headers: {
            "Content-Type": "application/json",
            "x-portal-csrf-token": csrfToken,
        },
        body: JSON.stringify(command),
    });
    if (response.ok) return response;

    const failure = (await response
        .json()
        .catch(() => null)) as IncomeError | null;
    throw new Error(
        (failure?.fieldErrors &&
            Object.values(failure.fieldErrors).flat()[0]) ||
            failure?.error ||
            "Unable to save. Try again shortly.",
    );
};

/** Prepare a single-use recipient before a new restricted key leaves the browser. */
const sealStripeKey = async (key: string, csrfToken: string) => {
    if (!isSecureOrigin(window.location.origin))
        throw new Error(
            "Open Stash over HTTPS or on this computer to add a Stripe key.",
        );

    const { credentialEnvelope, credentialRecipient, sealCredentials } =
        await import("@repo/shared/recovery-key-transport.ts");
    const response = await postCommand(
        "/api/income/stripe",
        { action: "prepare-connect" },
        csrfToken,
    );
    try {
        const recipient = credentialRecipient.parse(await response.json());
        return credentialEnvelope.parse(
            await sealCredentials("stripe-connect", recipient, { key }),
        );
    } catch {
        throw new Error(
            "Unable to prepare a secure Stripe key exchange. Try again.",
        );
    }
};

/** Send income and Stripe mutations and refresh the affected views after success. */
export function useIncomeCommand() {
    const { csrfToken } = useCsrf();
    const cache = useQueryClient();

    return async (command: IncomeCommand | StripeCommand) => {
        if (!csrfToken) throw new Error("Reload the page before saving.");
        const stripe = ["connect", "sync", "disconnect"].includes(
            command.action,
        );
        const payload =
            command.action === "connect" && command.key
                ? {
                      action: "connect",
                      sealedKey: await sealStripeKey(command.key, csrfToken),
                  }
                : command;
        await postCommand(
            stripe ? "/api/income/stripe" : "/api/income",
            payload,
            csrfToken,
        );
        await Promise.all([
            cache.invalidateQueries({ queryKey: ["budget-plan"] }),
            cache.invalidateQueries({ queryKey: ["income"] }),
            cache.invalidateQueries({ queryKey: ["transactions"] }),
        ]);
    };
}
