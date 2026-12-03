import {
    RelativeTimestamp,
    Timestamp,
    TimeZoneProvider,
} from "@repo/design-system/components/time";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import { InstanceConfigProvider } from "../../app/context/instance-config";

const defaults = {
    instanceName: "Fixture",
    currency: "AUD",
    brandfetchClientId: "",
    dateFormat: "DD/MM/YYYY",
    timeFormat: "h:mm a",
} as const;
let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    container?.remove();
    root = undefined;
    container = undefined;
    vi.useRealTimers();
});

it("server rendering preserves calendar dates while converting instants into the selected zone", () => {
    const html = renderToStaticMarkup(
        <InstanceConfigProvider
            value={{
                ...defaults,
                dateFormat: "MM/DD/YYYY",
                timeFormat: "HH:mm",
            }}
        >
            <TimeZoneProvider
                initialZone="America/Los_Angeles"
                accountZone="America/Los_Angeles"
            >
                <Timestamp value="2026-10-23" tooltip={false} />
                <Timestamp
                    value="2026-10-23T02:05:00Z"
                    zone="Invalid/Zone"
                    tooltip={false}
                    showZone={false}
                />
            </TimeZoneProvider>
        </InstanceConfigProvider>,
    );
    const times = new DOMParser()
        .parseFromString(html, "text/html")
        .querySelectorAll("time");
    expect(times[0].getAttribute("datetime")).toBe("2026-10-23");
    expect(times[0].textContent).toBe("10/23/2026");
    expect(times[1].getAttribute("datetime")).toBe("2026-10-23T02:05:00.000Z");
    expect(times[1].textContent).toBe("10/22/2026, 19:05");
});

it("updates the Today label at midnight in the selected zone", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-04T12:59:59.500Z"));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    await act(async () =>
        root?.render(
            <TimeZoneProvider
                accountZone="Australia/Sydney"
                initialZone="Australia/Sydney"
            >
                <RelativeTimestamp
                    value="2026-10-03T22:00:00Z"
                    tooltip={false}
                />
            </TimeZoneProvider>,
        ),
    );
    expect(container.textContent).toContain("Today, at");

    await act(async () => vi.advanceTimersByTime(500));
    expect(container.textContent).not.toContain("Today, at");
});

it("format changes update absolute and relative timestamps without changing another provider", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-24T12:00:00Z"));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const render = async (american: boolean) =>
        act(async () =>
            root?.render(
                <TimeZoneProvider accountZone="UTC" initialZone="UTC">
                    <InstanceConfigProvider
                        value={{
                            ...defaults,
                            dateFormat: american ? "MM/DD/YYYY" : "DD/MM/YYYY",
                            timeFormat: american ? "HH:mm" : "h:mm a",
                        }}
                    >
                        <div data-testid="selected">
                            <Timestamp
                                value="2026-10-23T18:05:00Z"
                                tooltip={false}
                                showZone={false}
                            />
                            <RelativeTimestamp
                                value="2026-10-23T18:05:00Z"
                                tooltip={false}
                            />
                        </div>
                    </InstanceConfigProvider>
                    <InstanceConfigProvider value={defaults}>
                        <div data-testid="other">
                            <Timestamp
                                value="2026-10-23T18:05:00Z"
                                tooltip={false}
                                showZone={false}
                            />
                        </div>
                    </InstanceConfigProvider>
                </TimeZoneProvider>,
            ),
        );
    await render(false);
    expect(
        container.querySelector('[data-testid="selected"]')?.textContent,
    ).toBe("23/10/2026, 6:05 pm23/10/2026, 6:05 pm");
    await render(true);
    expect(
        container.querySelector('[data-testid="selected"]')?.textContent,
    ).toBe("10/23/2026, 18:0510/23/2026, 18:05");
    expect(container.querySelector('[data-testid="other"]')?.textContent).toBe(
        "23/10/2026, 6:05 pm",
    );
});
