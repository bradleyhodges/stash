import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ComponentProps, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { InstanceBrand } from "@/app/components/layout/instance-brand";
import {
    instanceEntitlementsQueryKey,
    useInstanceEntitlements,
} from "@/lib/instance-services/entitlements";

// Vite loads SVGs as URLs; Next supplies their intrinsic dimensions at build time.
vi.mock("next/image", () => ({
    default: (props: ComponentProps<"img">) => createElement("img", props),
}));

let root: Root | undefined;
let container: HTMLDivElement;
let client: QueryClient;
const response = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status });
const observed: unknown[] = [];
const Probe = () => {
    const query = useInstanceEntitlements();
    observed.push(query.data);
    return null;
};
const render = async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root?.render(
            <QueryClientProvider client={client}>
                <InstanceBrand />
                <Probe />
            </QueryClientProvider>,
        ),
    );
};
const waitFor = async (check: () => void) => {
    await act(async () => vi.waitFor(check));
};
const refresh = async () => {
    await act(async () =>
        client.refetchQueries({ queryKey: instanceEntitlementsQueryKey }),
    );
};
afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    client?.clear();
    container?.remove();
    observed.length = 0;
    vi.unstubAllGlobals();
});

it("uses confirmed core entitlement, deduplicates readers, and retains it on a transient failure", async () => {
    const request = vi.fn(async (_url: string) =>
        response({
            confirmed: true,
            features: ["market_data"],
            credential: "must-not-cache",
        }),
    );
    vi.stubGlobal("fetch", request);
    await render();
    await waitFor(() =>
        expect(container.querySelector('img[alt="Pro"]')).not.toBeNull(),
    );
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[0]).toBe("/_core/pro/entitlements");
    expect(
        JSON.stringify(client.getQueryData(instanceEntitlementsQueryKey)),
    ).not.toContain("must-not-cache");
    request.mockImplementation(async () =>
        response({ error: "unavailable" }, 503),
    );
    await refresh();
    expect(container.querySelector('img[alt="Pro"]')).not.toBeNull();
    expect(client.getQueryData(instanceEntitlementsQueryKey)).toEqual({
        confirmed: true,
        features: ["market_data"],
    });
});

it.each([401, 403])(
    "clears confirmed data for every observer after access failure %s without a refetch loop",
    async (status) => {
        const request = vi.fn(async () =>
            response({ confirmed: true, features: [] }),
        );
        vi.stubGlobal("fetch", request);
        await render();
        await waitFor(() =>
            expect(container.querySelector('img[alt="Pro"]')).not.toBeNull(),
        );
        request.mockImplementation(async () => response({}, status));
        await refresh();
        await waitFor(() =>
            expect(container.querySelector('img[alt="Pro"]')).toBeNull(),
        );
        expect(
            client.getQueryData(instanceEntitlementsQueryKey),
        ).toBeUndefined();
        expect(observed.at(-1)).toBeUndefined();
        expect(request).toHaveBeenCalledTimes(2);
    },
);

it("never invents membership before confirmation or on an initial outage", async () => {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => response({}, 503)),
    );
    await render();
    await waitFor(() =>
        expect(client.getQueryState(instanceEntitlementsQueryKey)?.status).toBe(
            "error",
        ),
    );
    expect(container.querySelector('img[alt="Pro"]')).toBeNull();
    expect(client.getQueryData(instanceEntitlementsQueryKey)).toBeUndefined();
});
