import { webcrypto } from "node:crypto";
import { publicInstanceConfig } from "@repo/database/instance-config/resolve";
import { instanceConfigFields } from "@repo/database/instance-config/schema";
import {
    createCredentialRecipient,
    settingsCredentialEnvelope,
} from "@repo/shared/recovery-key-transport.ts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { postSettingsMutation } from "../auth/settings-credential-client";
import { useInstanceConfigMutation } from "../instance-config/client";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "fixture" }),
}));
afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

/** Publish the committed mutation handle before the test drives a save. */
const MutationProbe = ({
    onReady,
}: {
    onReady: (mutation: ReturnType<typeof useInstanceConfigMutation>) => void;
}) => {
    const mutation = useInstanceConfigMutation();
    useEffect(() => {
        onReady(mutation);
    }, [mutation, onReady]);

    return null;
};

it("sends only the sealed patch when a user replaces an integration key", async () => {
    // Exercise the real credential exchange with Web Crypto in the jsdom window
    vi.stubGlobal("crypto", webcrypto);

    const recipient = await createCredentialRecipient(
        "instance-settings",
        "8246d8d7-651c-466a-a148-c0da6b05a9ec",
    );
    const input = {
        version: 2,
        values: { redbark_api_key: "synthetic-browser-test", currency: "USD" },
    };
    const fetcher = vi
        .fn<(path: string, options: RequestInit) => Promise<Response>>()
        .mockResolvedValueOnce(Response.json(recipient.recipient))
        .mockResolvedValueOnce(Response.json({ success: true }));
    vi.stubGlobal("fetch", fetcher);

    await expect(
        postSettingsMutation(
            "/api/admin/instance-config",
            "instance-settings",
            input,
            "fixture",
            "Save failed",
        ),
    ).resolves.toEqual({ success: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1].body))).toEqual({
        requestCredentialRecipient: true,
    });
    const submitted = String(fetcher.mock.calls[1]?.[1].body);
    expect(submitted).not.toContain(input.values.redbark_api_key);
    const { sealedCredentials } = JSON.parse(submitted);
    await expect(
        recipient.open(settingsCredentialEnvelope.parse(sealedCredentials)),
    ).resolves.toEqual(input);
});

it("refreshes server-rendered display preferences only after a successful versioned save", async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const state = publicInstanceConfig(
        {
            version: 2,
            updated_at: "2026-10-23T00:00:00Z",
            values: instanceConfigFields.parse({ date_format: "MM/DD/YYYY" }),
        },
        {},
    );
    const request = vi
        .fn()
        .mockResolvedValueOnce(
            new Response(JSON.stringify(state), { status: 200 }),
        )
        .mockResolvedValueOnce(
            new Response(JSON.stringify({ error: "Settings changed" }), {
                status: 409,
            }),
        );
    vi.stubGlobal("fetch", request);
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    let mutation: ReturnType<typeof useInstanceConfigMutation> | undefined;
    try {
        await act(async () =>
            root.render(
                <QueryClientProvider client={client}>
                    <MutationProbe
                        onReady={(current) => {
                            mutation = current;
                        }}
                    />
                </QueryClientProvider>,
            ),
        );
        await act(async () => {
            await mutation?.mutateAsync({
                version: 1,
                values: { date_format: "MM/DD/YYYY" },
            });
        });
        expect(refresh).toHaveBeenCalledOnce();
        expect(client.getQueryData(["instance-config"])).toEqual(state);
        expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
            version: 1,
            values: { date_format: "MM/DD/YYYY" },
        });
        await act(async () => {
            await expect(
                mutation?.mutateAsync({
                    version: 1,
                    values: { time_format: "HH:mm" },
                }),
            ).rejects.toThrow();
        });
        expect(refresh).toHaveBeenCalledOnce();
    } finally {
        await act(async () => root.unmount());
        client.clear();
        container.remove();
    }
});

it("cancels old financial reads and marks each currency stale before refreshing settings", async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const state = publicInstanceConfig(
        {
            version: 2,
            updated_at: "2026-11-02T00:00:00Z",
            values: instanceConfigFields.parse({ currency: "USD" }),
        },
        {},
    );
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(JSON.stringify(state))),
    );
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    const keys = [
        ["wealth", 1, "all", "AUD"],
        ["budget-plan", "2026-11-02", "NZD"],
        ["transactions", "insights", "fixture", "AUD"],
    ];
    const late: (() => void)[] = [];
    const signals: AbortSignal[] = [];
    const requests = keys.map((queryKey) => {
        client.setQueryData(queryKey, "previous");
        return client
            .fetchQuery({
                queryKey,
                queryFn: ({ signal }) => {
                    signals.push(signal);
                    return new Promise<string>((resolve) =>
                        late.push(() => resolve("stale response")),
                    );
                },
            })
            .catch(() => undefined);
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    let mutation: ReturnType<typeof useInstanceConfigMutation> | undefined;
    try {
        await act(async () =>
            root.render(
                <QueryClientProvider client={client}>
                    <MutationProbe
                        onReady={(current) => {
                            mutation = current;
                        }}
                    />
                </QueryClientProvider>,
            ),
        );
        await act(async () =>
            mutation?.mutateAsync({ version: 1, values: { currency: "USD" } }),
        );
        expect(signals).toHaveLength(3);
        expect(signals.every((signal) => signal.aborted)).toBe(true);
        for (const resolve of late) resolve();
        await Promise.all(requests);
        for (const key of keys) {
            expect(client.getQueryData(key)).toBe("previous");
            expect(client.getQueryState(key)?.isInvalidated).toBe(true);
        }
        expect(refresh).toHaveBeenCalledOnce();
    } finally {
        await act(async () => root.unmount());
        client.clear();
        container.remove();
    }
});
