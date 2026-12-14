import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CalendarPreferences } from "../../app/components/settings/preferences/calendar";
import { PreferenceTabs } from "../../app/components/settings/preferences/tabs";
import { DaysInQuarter } from "../../app/components/wealth/overview/days-in-quarter";
import { CsrfProvider } from "../../app/context/csrf-provider";
import { useCalendarPreferences } from "../wealth/calendar-preferences";

vi.mock("@repo/design-system/hooks/use-mobile", () => ({
    useIsMobile: () => false,
}));
vi.mock("next/dynamic", () => ({
    default: () => () => <p>Category settings</p>,
}));

// Exercise the form's edits, saving and cache behavior with native input events.
// The shared select controls have their own keyboard/portal coverage.
vi.mock("../../app/components/wealth/forms/select-field", () => ({
    SelectField: ({
        label,
        value,
        onValueChange,
        disabled,
        children,
    }: {
        label: string;
        value: number;
        onValueChange: (value: string) => void;
        disabled: boolean;
        children: ReactNode;
    }) => (
        <label>
            {label}
            <select
                aria-label={label}
                value={value}
                disabled={disabled}
                onChange={(event) => onValueChange(event.target.value)}
            >
                {children}
            </select>
        </label>
    ),
    TimezoneSelectField: ({
        label,
        value,
        onValueChange,
        disabled,
    }: {
        label: string;
        value: string;
        onValueChange: (value: string) => void;
        disabled: boolean;
    }) => (
        <label>
            {label}
            <select
                aria-label={label}
                value={value}
                disabled={disabled}
                onChange={(event) => onValueChange(event.target.value)}
            >
                <option>Australia/Perth</option>
                <option>UTC</option>
            </select>
        </label>
    ),
}));

const preferences = { startMonth: 7, startDay: 1, timeZone: "Australia/Perth" };
const key = ["wealth", "calendar-preferences"];
let cache: QueryClient;
let root: Root;
let container: HTMLDivElement;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

const Quarter = (): ReactElement => (
    <DaysInQuarter query={useCalendarPreferences()} />
);

/** Flush React Query's notification timer without advancing the calendar. */
const flush = async () => {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
    });
};

/**
 * Mounts the real providers so settings and overview share persisted state.
 *
 * @param settings - Whether to mount the settings editor alongside the countdown.
 */
const render = async (settings: boolean = false): Promise<void> => {
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <CsrfProvider csrfToken={"a".repeat(128)}>
                    <Quarter />

                    {settings && <CalendarPreferences />}
                </CsrfProvider>
            </QueryClientProvider>,
        ),
    );

    await flush();
};

/** Change the test select through React's native change event. */
const select = async (label: string, value: string) => {
    const field = container.querySelector<HTMLSelectElement>(
        `select[aria-label="${label}"]`,
    );
    if (!field) throw new Error(`Missing ${label}`);
    await act(async () => {
        field.value = value;
        field.dispatchEvent(new Event("change", { bubbles: true }));
    });
};

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-05T00:00:00Z"));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json(preferences));
    vi.stubGlobal("fetch", fetchMock);
    cache = new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: Infinity },
            mutations: { retry: false },
        },
    });
    cache.setQueryData(key, preferences);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    cache.clear();
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

it("shows the correct quarter, inclusive dates and accessible progress", async () => {
    await render();
    expect(container.textContent).toContain("FY26–27 · Q2");
    expect(container.textContent).toContain("57");
    expect(
        Array.from(container.querySelectorAll("time")).map(
            (node) => node.dateTime,
        ),
    ).toEqual(["2026-10-01", "2026-12-31"]);
    const progress = container.querySelector('[role="progressbar"]');
    expect(progress?.getAttribute("aria-valuenow")).toBe("35");
    expect(progress?.getAttribute("aria-valuemax")).toBe("92");
    expect(progress?.getAttribute("aria-valuetext")).toContain(
        "57 days remaining, including today",
    );
});

it("rolls over at midnight and resyncs after returning to the tab", async () => {
    vi.setSystemTime(new Date("2026-12-31T15:59:59Z"));
    await render();
    expect(container.textContent).toContain("day left until quarter end");
    await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
    });
    expect(container.textContent).toContain("FY26–27 · Q3");
    expect(
        container
            .querySelector('[role="progressbar"]')
            ?.getAttribute("aria-valuenow"),
    ).toBe("0");
    vi.setSystemTime(new Date("2027-07-01T00:00:00Z"));
    await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(container.textContent).toContain("FY27–28 · Q1");
    await act(async () => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
    root = createRoot(container);
});

it("does not invent a calendar while loading and supports retrying a failed read", async () => {
    cache.removeQueries({ queryKey: key });
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await render();
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
    expect(container.textContent).toContain(
        "Your calendar couldn't be updated",
    );
    const retry = Array.from(container.querySelectorAll("button")).find(
        (node) => node.textContent === "Try again",
    );
    await act(async () => retry?.click());
    await flush();
    expect(container.textContent).toContain("FY26–27 · Q2");
});

it("preserves an unsaved month while visiting Categories and returning to General", async () => {
    history.replaceState({}, "", "/settings/preferences");
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <CsrfProvider csrfToken={"a".repeat(128)}>
                    <PreferenceTabs>
                        <CalendarPreferences />
                    </PreferenceTabs>
                </CsrfProvider>
            </QueryClientProvider>,
        ),
    );

    // Returning to the panel should recover local edits without touching the saved calendar
    await select("Start month", "1");
    const [general, categories] =
        container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    await act(async () => categories.click());
    expect(container.textContent).toContain("Category settings");
    await act(async () => general.click());
    expect(
        container.querySelector<HTMLSelectElement>(
            'select[aria-label="Start month"]',
        )?.value,
    ).toBe("1");
    expect(container.textContent).toContain("You have unsaved changes.");
    expect(cache.getQueryData(key)).toEqual(preferences);
    expect(fetchMock).not.toHaveBeenCalled();
});

it("retains failed edits, sends CSRF protection and updates the countdown only after saving", async () => {
    await render(true);
    await select("Start month", "1");
    await select("Calendar time zone", "UTC");
    expect(container.textContent).toContain("FY26–27 · Q2");
    fetchMock.mockResolvedValueOnce(Response.json({}, { status: 503 }));
    await act(async () =>
        container
            .querySelector("form")
            ?.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
    );
    await flush();
    expect(container.textContent).toContain("could not be saved");
    expect(
        container.querySelector<HTMLSelectElement>(
            'select[aria-label="Start month"]',
        )?.value,
    ).toBe("1");
    expect(cache.getQueryData(key)).toEqual(preferences);

    const saved = { startMonth: 1, startDay: 1, timeZone: "UTC" };
    fetchMock.mockResolvedValueOnce(Response.json(saved));
    await act(async () =>
        container
            .querySelector("form")
            ?.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
    );
    await flush();
    expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/wealth/calendar-preferences",
        expect.objectContaining({
            method: "POST",
            body: JSON.stringify(saved),
            headers: expect.objectContaining({
                "x-portal-csrf-token": "a".repeat(128),
            }),
        }),
    );
    expect(cache.getQueryData(key)).toEqual(saved);
    expect(container.textContent).toContain("Calendar saved.");
    expect(container.textContent).toContain("FY2026 · Q4");
});

it("clamps an edited month-end and prevents duplicate submissions while saving", async () => {
    cache.setQueryData(key, { ...preferences, startMonth: 1, startDay: 31 });
    await render(true);
    await select("Start month", "2");
    expect(
        container.querySelector<HTMLSelectElement>(
            'select[aria-label="Start day"]',
        )?.value,
    ).toBe("28");
    let finish: ((response: Response) => void) | undefined;
    fetchMock.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                finish = resolve;
            }),
    );
    await act(async () =>
        container
            .querySelector("form")
            ?.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
    );
    await flush();
    expect(
        container.querySelector<HTMLButtonElement>('button[type="submit"]')
            ?.disabled,
    ).toBe(true);
    expect(
        Array.from(container.querySelectorAll("select")).every(
            (field) => field.disabled,
        ),
    ).toBe(true);
    await act(async () =>
        container
            .querySelector("form")
            ?.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () =>
        finish?.(
            Response.json({ ...preferences, startMonth: 2, startDay: 28 }),
        ),
    );
    await flush();
});
