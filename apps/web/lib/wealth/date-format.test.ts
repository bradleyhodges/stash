import { afterEach, expect, it, vi } from "vitest";

import {
    getFormatLocale,
    sampleDate,
    setDateRegion,
    zonedDateLabel,
} from "../dateFormat";

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

it("reuses a region preview while honouring changes to browser and saved region preferences", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
    });
    vi.stubGlobal("navigator", { languages: ["en-US"] });
    const format = vi.spyOn(Intl, "DateTimeFormat");
    const initial = sampleDate("en", "auto");
    const count = format.mock.calls.length;
    expect(count).toBeGreaterThan(0);
    expect(sampleDate("en", "auto")).toBe(initial);
    expect(format).toHaveBeenCalledTimes(count);
    expect(getFormatLocale()).toMatch(/^en-US/);

    vi.stubGlobal("navigator", { languages: ["en-GB"] });
    expect(getFormatLocale()).toMatch(/^en-GB/);
    expect(sampleDate("en", "auto")).not.toBe(initial);
    setDateRegion("AU");
    expect(getFormatLocale()).toMatch(/^en-AU/);
});

it("compares the schedule year inside its named zone at the new-year boundary", () => {
    vi.stubGlobal("navigator", { languages: ["en-AU"] });
    vi.setSystemTime(new Date("2026-01-01T01:00:00Z"));
    const scheduled = "2025-12-31T01:00:00Z";

    expect(zonedDateLabel(scheduled, "UTC")).toContain("2025");
    expect(zonedDateLabel(scheduled, "America/New_York")).not.toContain("2025");
});
