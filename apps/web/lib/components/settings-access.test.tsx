import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
    useApplicationSettings,
    useSettingsMutation,
} from "../notifications/client";

vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "test" }),
}));

let cache: QueryClient;
let root: Root;
let container: HTMLDivElement;
let save: ReturnType<typeof useSettingsMutation>["mutateAsync"];
const fetchMock = vi.fn<typeof fetch>();

function Settings() {
    const query = useApplicationSettings(1);
    save = useSettingsMutation(true).mutateAsync;

    return (
        <output>
            {query.data ? "Private settings" : "Settings unavailable"}
        </output>
    );
}

beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    cache = new QueryClient({
        defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
        },
    });
    cache.setQueryData(["application-settings", 1], { version: 1 });
    cache.setQueryData(["application-settings", 2], { version: 1 });
    cache.setQueryData(["notifications"], { version: 1 });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <Settings />
            </QueryClientProvider>,
        ),
    );
    expect(container.textContent).toBe("Private settings");
    expect(fetchMock).not.toHaveBeenCalled();
});

afterEach(async () => {
    await act(async () => root.unmount());
    cache.clear();
    container.remove();
    vi.unstubAllGlobals();
});

it.each([401, 403])(
    "removes cached settings immediately after a denied save (%s), even if the access recheck fails",
    async (status) => {
        let finishRead: ((response: Response) => void) | undefined;
        fetchMock.mockImplementation(async (_url, init) => {
            if (init?.method === "POST")
                return Response.json({ error: "Access denied" }, { status });

            return new Promise<Response>((resolve) => {
                finishRead = resolve;
            });
        });
        let result: Promise<unknown>;
        await act(async () => {
            result = save({ action: "save" }).catch((error: unknown) => error);
        });
        await vi.waitFor(() => expect(finishRead).toBeTypeOf("function"));
        expect(cache.getQueryData(["application-settings", 1])).toBeUndefined();
        expect(cache.getQueryData(["application-settings", 2])).toBeUndefined();
        await act(async () => {
            finishRead?.(
                Response.json({ error: "Unavailable" }, { status: 503 }),
            );
            await result;
        });
        await vi.waitFor(() =>
            expect(container.textContent).toBe("Settings unavailable"),
        );
        expect(cache.getQueryData(["notifications"])).toEqual(
            status === 401 ? undefined : { version: 1 },
        );
    },
);

it.each([
    [503, { error: "Unavailable" }],
    [403, { error: "Reload this page and try again", code: "csrf_invalid" }],
])(
    "retains the draft cache after a non-access save failure (%s)",
    async (status, body) => {
        fetchMock.mockResolvedValue(Response.json(body, { status }));
        await act(async () => {
            await save({ action: "save" }).catch(() => undefined);
        });
        expect(cache.getQueryData(["application-settings", 1])).toEqual({
            version: 1,
        });
        expect(container.textContent).toBe("Private settings");
        expect(fetchMock).toHaveBeenCalledTimes(1);
    },
);
