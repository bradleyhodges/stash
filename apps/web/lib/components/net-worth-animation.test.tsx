import { act, Profiler, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NetWorthHero } from "../../app/components/wealth/overview/net-worth-hero";
import type { Snapshot } from "../wealth/types";

// Keep the real chart and its animation; only bypass Next's deferred module loader.
vi.mock(
    "../../app/components/wealth/overview/charts",
    async () => import("../../app/components/wealth/overview/plots"),
);

// These independent text animations need browser layout and are not the chart under test.
vi.mock("torph/react", () => ({
    TextMorph: ({ children }: { children: ReactNode }) => (
        <span>{children}</span>
    ),
}));
vi.mock("@repo/design-system/components/magic/number-ticker", () => ({
    NumberTicker: ({ value }: { value: string | number }) => (
        <span>{value}</span>
    ),
}));

const snapshots: Snapshot[] = [
    { date: "2023-05-14", assets: 100 },
    { date: "2024-06-30", assets: 140 },
    { date: "2026-11-04", assets: 170 },
    { date: "2026-11-05", assets: 180 },
].map((row) => ({
    ...row,
    id: row.date,
    currency: "AUD",
    liabilities: 20,
    super: 50,
    excludedCurrencies: [],
    incomplete: false,
}));

const props = {
    netWorth: 210.25,
    incomplete: false,
    snapshots,
    partial: false,
    sheet: { own: [], owe: [], ownTotal: 230, oweTotal: 20, cash: 0 },
    currency: "AUD",
};

let container: HTMLDivElement;
let root: Root;
let reducedMotion = false;

/** Flush one browser frame at a time so React commits intermediate animation frames. */
const advance = async (milliseconds: number) => {
    for (let elapsed = 0; elapsed < milliseconds; elapsed += 16)
        await act(async () => {
            vi.advanceTimersByTime(Math.min(16, milliseconds - elapsed));
        });
};

/** The reveal rectangle is present only while the real area entrance is running. */
const revealWidth = (): number | null => {
    const rect = container.querySelector(".recharts-area clipPath rect");

    return rect ? Number(rect.getAttribute("width")) : null;
};

beforeEach(() => {
    reducedMotion = false;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-05T02:00:00Z"));
    vi.stubGlobal("matchMedia", (query: string) => ({
        matches: reducedMotion && query === "(prefers-reduced-motion: reduce)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: () => true,
    }));
    // jsdom cannot measure containers; supply a stable viewport to ResponsiveContainer.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 640,
        bottom: 256,
        width: 640,
        height: 256,
        toJSON: () => ({}),
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("net worth chart animation", () => {
    it("animates the real cents ticker to a two-digit amount", async () => {
        vi.useRealTimers();
        const { NumberTicker } = await vi.importActual<
            typeof import("@repo/design-system/components/magic/number-ticker")
        >("@repo/design-system/components/magic/number-ticker");
        vi.stubGlobal(
            "IntersectionObserver",
            class {
                constructor(
                    private readonly notify: IntersectionObserverCallback,
                ) {}
                observe(target: Element) {
                    this.notify(
                        [
                            {
                                target,
                                isIntersecting: true,
                            } as IntersectionObserverEntry,
                        ],
                        this as unknown as IntersectionObserver,
                    );
                }
                unobserve() {}
                disconnect() {}
            },
        );
        await act(async () =>
            root.render(
                <NumberTicker
                    startValue="00"
                    value="05"
                    minimumIntegerDigits={2}
                />,
            ),
        );
        await vi.waitFor(() => expect(container.textContent).toBe("05"), {
            timeout: 4000,
        });
    });

    it.each([
        [-210.05, "AUD", "-$210.05"],
        [210, "JPY", "JPY 210"],
        [0.005, "KWD", "KWD 0.005"],
    ] as const)(
        "preserves the displayed amount and currency for %s %s",
        async (netWorth, currency, expected) => {
            await act(async () =>
                root.render(
                    <NetWorthHero
                        {...props}
                        netWorth={netWorth}
                        currency={currency}
                    />,
                ),
            );
            const headline = container.querySelector("p.text-4xl");
            const normalize = (value?: string | null) =>
                value?.replace(/\s/g, "");
            expect(
                normalize(headline?.querySelector(".sr-only")?.textContent),
            ).toBe(normalize(expected));
            expect(
                normalize(
                    headline?.querySelector('[aria-hidden="true"]')
                        ?.textContent,
                ),
            ).toBe(normalize(expected));
        },
    );

    it("continues revealing through headline and parent updates, then settles", async () => {
        const commits = vi.fn();
        const render = async (netWorth = props.netWorth) => {
            await act(async () => {
                root.render(
                    <Profiler id="net-worth" onRender={commits}>
                        <NetWorthHero {...props} netWorth={netWorth} />
                    </Profiler>,
                );
            });
        };

        await render();
        await advance(320);
        const early = revealWidth();
        expect(early).not.toBeNull();
        expect(early).toBeGreaterThan(0);

        // The reveal should keep advancing between frames until its duration elapses.
        await advance(240);
        const middle = revealWidth();
        expect(middle).not.toBeNull();
        expect(middle).toBeGreaterThan(Number(early));
        expect(middle).toBeLessThan(320);

        await render(211.25);
        expect(revealWidth()).toBe(middle);
        await advance(600);
        expect(revealWidth()).toBeGreaterThan(Number(middle));

        await advance(840);
        expect(revealWidth()).toBeNull();
        expect(container.querySelector(".recharts-area-curve")).not.toBeNull();
        const settledCommits = commits.mock.calls.length;
        await advance(800);
        expect(commits.mock.calls.length).toBe(settledCommits);
    });

    it("shows the complete chart immediately when reduced motion is requested", async () => {
        reducedMotion = true;
        await act(async () => root.render(<NetWorthHero {...props} />));

        expect(container.querySelector(".recharts-area-curve")).not.toBeNull();
        expect(revealWidth()).toBeNull();
    });

    it("still updates the curve when the selected period or saved values change", async () => {
        await act(async () => root.render(<NetWorthHero {...props} />));
        const all = [...container.querySelectorAll("button")].find((button) =>
            button.textContent?.startsWith("All"),
        );
        await act(async () => all?.click());
        await advance(1800);
        const fullHistory = container
            .querySelector(".recharts-area-curve")
            ?.getAttribute("d");
        expect(fullHistory).toBeTruthy();

        const month = [...container.querySelectorAll("button")].find((button) =>
            button.textContent?.startsWith("1M"),
        );
        expect(month).toBeDefined();
        await act(async () => month?.click());
        await advance(1800);
        expect(month?.getAttribute("aria-pressed")).toBe("true");
        const recentHistory = container
            .querySelector(".recharts-area-curve")
            ?.getAttribute("d");
        expect(recentHistory).toBeTruthy();
        expect(recentHistory).not.toBe(fullHistory);

        await act(async () =>
            root.render(
                <NetWorthHero
                    {...props}
                    snapshots={snapshots.map((snapshot) =>
                        snapshot.date === "2026-11-05"
                            ? { ...snapshot, assets: 240 }
                            : snapshot,
                    )}
                />,
            ),
        );
        await advance(1800);
        expect(
            container.querySelector(".recharts-area-curve")?.getAttribute("d"),
        ).not.toBe(recentHistory);
        expect(container.textContent).toContain("270");
    });
});
