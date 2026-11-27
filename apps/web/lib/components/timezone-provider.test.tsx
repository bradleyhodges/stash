import { createRequire } from "node:module";
import {
    TimeZoneProvider,
    useTimeZone,
} from "@repo/design-system/components/time";
import * as context from "@repo/design-system/components/time/timezone-context";
import * as publicTimeZone from "@repo/design-system/components/time/timezone-provider";
import * as provider from "@repo/design-system/components/time/viewer-zone-provider";
import * as zones from "@repo/design-system/lib/time/zone";
import { act } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let container: HTMLDivElement;
let root: Root | undefined;

/** Expose the device confirmation and account preference independently during hydration. */
const ZoneProbe = () => {
    const { viewerZone, resolved, accountZone } = useTimeZone();

    return (
        <output>
            {viewerZone}|{String(resolved)}|{accountZone}
        </output>
    );
};

const tree = (
    <TimeZoneProvider initialZone="UTC" accountZone="Europe/London">
        <ZoneProbe />
    </TimeZoneProvider>
);

it("preserves the public exports and gives Next.js a component-only refresh boundary", () => {
    const require = createRequire(import.meta.url);
    const refresh =
        require("next/dist/compiled/@next/react-refresh-utils/dist/internal/helpers")
            .default as { isReactRefreshBoundary: (module: object) => boolean };

    expect(publicTimeZone.TimeZoneProvider).toBe(provider.TimeZoneProvider);
    expect(publicTimeZone.useTimeZone).toBe(context.useTimeZone);
    expect(publicTimeZone.getTimeZoneOffset).toBe(zones.getTimeZoneOffset);
    expect(refresh.isReactRefreshBoundary(provider)).toBe(true);
});

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    container = document.createElement("div");
    document.body.append(container);
});

afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

it("hydrates the server hint and updates a mounted viewer on resume, including a return to the original hint", async () => {
    const readZone = vi
        .spyOn(zones, "resolveViewerZone")
        .mockReturnValue("Australia/Perth");
    const set = vi.fn(async (_cookie: { value: string }) => {});
    vi.stubGlobal("cookieStore", { set });
    container.innerHTML = renderToString(tree);
    expect(container.textContent).toBe("UTC|false|Europe/London");
    expect(readZone).not.toHaveBeenCalled();

    const onRecoverableError = vi.fn();
    await act(async () => {
        root = hydrateRoot(container, tree, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.textContent).toBe("Australia/Perth|true|Europe/London");

    readZone.mockReturnValue("America/Los_Angeles");
    await act(async () =>
        document.dispatchEvent(new Event("visibilitychange")),
    );
    expect(container.textContent).toBe(
        "America/Los_Angeles|true|Europe/London",
    );

    readZone.mockReturnValue("UTC");
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(set.mock.calls.map(([cookie]) => cookie.value)).toEqual([
        "Australia%2FPerth",
        "America%2FLos_Angeles",
        "UTC",
    ]);
    expect(container.textContent).toBe("UTC|true|Europe/London");
});

it("detects foreground clock settings changes and stops checking after unmount", async () => {
    vi.useFakeTimers();
    const readZone = vi
        .spyOn(zones, "resolveViewerZone")
        .mockReturnValue("UTC");
    vi.stubGlobal("cookieStore", { set: vi.fn() });
    root = createRoot(container);
    await act(async () => root?.render(tree));
    readZone.mockReturnValue("Pacific/Auckland");
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(container.textContent).toBe("Pacific/Auckland|true|Europe/London");

    await act(async () => root?.unmount());
    root = undefined;
    readZone.mockClear();
    await act(async () => {
        window.dispatchEvent(new Event("focus"));
        document.dispatchEvent(new Event("visibilitychange"));
        await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(readZone).not.toHaveBeenCalled();
});

it("keeps an older pending cookie write from overwriting the newest device zone", async () => {
    const readZone = vi
        .spyOn(zones, "resolveViewerZone")
        .mockReturnValue("Australia/Perth");
    let release: (() => void) | undefined;
    const pending = new Promise<void>((resolve) => {
        release = resolve;
    });
    const set = vi
        .fn(async (_cookie: { value: string }) => {})
        .mockReturnValueOnce(pending);
    vi.stubGlobal("cookieStore", { set });
    root = createRoot(container);
    await act(async () => root?.render(tree));

    readZone.mockReturnValue("Pacific/Auckland");
    await act(async () => window.dispatchEvent(new Event("pageshow")));
    expect(container.textContent).toBe("Pacific/Auckland|true|Europe/London");
    expect(set).toHaveBeenCalledTimes(1);
    await act(async () => release?.());
    expect(set.mock.calls.map(([cookie]) => cookie.value)).toEqual([
        "Australia%2FPerth",
        "Pacific%2FAuckland",
    ]);
});

it.each(["missing", "rejecting"])(
    "persists the device hint when the Cookie Store is %s",
    async (mode) => {
        vi.spyOn(zones, "resolveViewerZone").mockReturnValue("Australia/Perth");
        vi.stubGlobal(
            "cookieStore",
            mode === "missing"
                ? undefined
                : {
                      set: vi
                          .fn()
                          .mockRejectedValue(
                              new DOMException(
                                  "Storage unavailable",
                                  "SecurityError",
                              ),
                          ),
                  },
        );
        const write = vi
            .spyOn(document, "cookie", "set")
            .mockImplementation(() => {});
        root = createRoot(container);
        await act(async () => root?.render(tree));

        expect(write).toHaveBeenCalledTimes(1);
        expect(write.mock.calls[0]?.[0]).toMatch(
            /^aura\.tz=Australia%2FPerth;/,
        );
        expect(container.textContent).toBe(
            "Australia/Perth|true|Europe/London",
        );
    },
);

it("keeps the live device zone when cookie persistence is blocked", async () => {
    vi.spyOn(zones, "resolveViewerZone").mockReturnValue("Australia/Perth");
    vi.stubGlobal("cookieStore", undefined);
    vi.spyOn(document, "cookie", "set").mockImplementation(() => {
        throw new DOMException("Storage blocked", "SecurityError");
    });
    root = createRoot(container);
    await act(async () => root?.render(tree));
    expect(container.textContent).toBe("Australia/Perth|true|Europe/London");
});
