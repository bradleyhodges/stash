import {
    type QueryClient,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TanstackProvider } from "@/app/providers/tanstack";

let root: Root;
let container: HTMLDivElement;
const clients = new Map<string, QueryClient>();

function CachedBalance({ name }: { name: string }) {
    clients.set(name, useQueryClient());
    const query = useQuery<string>({
        queryKey: ["wealth"],
        queryFn: async () => "Loaded account balance",
        enabled: false,
    });

    return <output data-account={name}>{query.data ?? "Loading"}</output>;
}

async function renderAccount(accountId: string) {
    await act(async () => {
        root.render(
            <TanstackProvider accountId={accountId}>
                <CachedBalance name={accountId} />
            </TanstackProvider>,
        );
    });
    const client = clients.get(accountId);
    if (!client) throw new Error("Account cache was not mounted");

    return client;
}

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    for (const client of clients.values()) client.clear();
    clients.clear();
    container.remove();
});

it("keeps separately mounted account providers isolated", async () => {
    await act(async () => {
        root.render(
            <>
                <TanstackProvider accountId="first">
                    <CachedBalance name="first" />
                </TanstackProvider>
                <TanstackProvider accountId="second">
                    <CachedBalance name="second" />
                </TanstackProvider>
            </>,
        );
    });
    const first = clients.get("first");
    const second = clients.get("second");
    first?.setQueryData(["wealth"], "First account balance");

    expect(second?.getQueryData(["wealth"])).toBeUndefined();
    expect(first).not.toBe(second);
});

it("retains cached data during navigation within the same account", async () => {
    const first = await renderAccount("first");
    await act(async () => {
        first.setQueryData(["wealth"], "First account balance");
    });

    const next = await renderAccount("first");

    expect(next).toBe(first);
    expect(container.textContent).toBe("First account balance");
});

it("shows no previous account data when the authenticated account changes", async () => {
    const first = await renderAccount("first");
    first.setQueryData(["wealth"], "First account balance");

    const second = await renderAccount("second");

    expect(container.textContent).toBe("Loading");
    expect(second.getQueryData(["wealth"])).toBeUndefined();
    expect(first.getQueryCache().getAll()).toHaveLength(0);
});

it("cancels old requests and ignores their late results after an account change", async () => {
    const first = await renderAccount("first");
    let signal: AbortSignal | undefined;
    let resolveRequest: (value: string) => void = () => {};
    const request = first.fetchQuery({
        queryKey: ["income"],
        queryFn: ({ signal: requestSignal }) => {
            signal = requestSignal;

            return new Promise<string>((resolve) => {
                resolveRequest = resolve;
            });
        },
    });
    const settled = request.catch(() => undefined);

    const second = await renderAccount("second");

    expect(signal?.aborted).toBe(true);
    resolveRequest("First account income");
    await settled;
    expect(first.getQueryCache().getAll()).toHaveLength(0);
    expect(second.getQueryData(["income"])).toBeUndefined();
});

it("clears private query and mutation caches when leaving authenticated routes", async () => {
    const first = await renderAccount("first");
    first.setQueryData(["wealth"], "First account balance");
    const mutation = first.getMutationCache().build(first, {
        mutationFn: async () => "Saved private settings",
    });
    await mutation.execute(undefined);

    await act(async () => root.render(<p>Sign in</p>));

    expect(first.getQueryCache().getAll()).toHaveLength(0);
    expect(first.getMutationCache().getAll()).toHaveLength(0);
    await renderAccount("first");
    expect(container.textContent).toBe("Loading");
});

it("keeps active queries usable through Strict Mode effect replay", async () => {
    function ActiveBalance() {
        const client = useQueryClient();
        clients.set("strict", client);
        const query = useQuery({
            queryKey: ["wealth"],
            queryFn: async () => "Current account balance",
            staleTime: 30_000,
        });

        return <output>{query.data ?? "Loading"}</output>;
    }

    await act(async () => {
        root.render(
            <StrictMode>
                <TanstackProvider accountId="first">
                    <ActiveBalance />
                </TanstackProvider>
            </StrictMode>,
        );
    });
    await vi.waitFor(() => {
        expect(container.textContent).toBe("Current account balance");
    });
    expect(clients.get("strict")?.getQueryData(["wealth"])).toBe(
        "Current account balance",
    );
});
