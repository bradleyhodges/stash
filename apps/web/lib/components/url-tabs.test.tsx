import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import { act } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import { UrlTabs } from "../../app/components/wealth/shared/url-tabs";
import { writeLocation } from "../navigation/location";
import { useTabPage, useUrlTab } from "../navigation/use-url-tab";

let root: Root | undefined;
let container: HTMLDivElement;

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

beforeEach(() => {
    window.history.replaceState({}, "", "/budget?period=monthly");
    container = document.createElement("div");
    document.body.append(container);
});

afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    container.remove();
    vi.restoreAllMocks();
});

function BudgetTabs() {
    return (
        <UrlTabs values={["overview", "items"]} defaultValue="overview">
            <TabsList aria-label="Budget">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="items">Items</TabsTrigger>
            </TabsList>
            <TabsContent value="overview">Budget overview</TabsContent>
            <TabsContent value="items">Budget items</TabsContent>
        </UrlTabs>
    );
}

function IncomeTabs({
    initialSection = "employment",
}: {
    initialSection?: "employment" | "rental";
}) {
    const [tab, setTab] = useUrlTab({
        values: ["employment", "rental"],
        defaultValue: initialSection,
        queryKey: "section",
        recordPrefixes: { employment: "employment-" },
    });
    const [page, setPage] = useTabPage(tab);

    return (
        <Tabs value={tab} onValueChange={setTab}>
            <TabsList aria-label="Income">
                <TabsTrigger value="employment">Employment</TabsTrigger>
                <TabsTrigger value="rental">Rental</TabsTrigger>
            </TabsList>
            <output>
                {tab}:{page}
            </output>
            <button type="button" onClick={() => setPage(page + 1)}>
                Next page
            </button>
        </Tabs>
    );
}

async function render(element = <BudgetTabs />) {
    root = createRoot(container);
    await act(async () => root?.render(element));
}

async function click(label: string) {
    const button = Array.from(
        container.querySelectorAll<HTMLButtonElement>("button"),
    ).find((element) => element.textContent === label);
    if (!button) throw new Error(`Button ${label} missing`);
    await act(async () => button.click());
}

async function traverse(direction: "back" | "forward") {
    await act(async () => {
        await new Promise<void>((resolve) => {
            window.addEventListener("popstate", () => resolve(), {
                once: true,
            });
            window.history[direction]();
        });
    });
}

describe("URL tabs", () => {
    it("opens a pasted hash and pushes tab changes without dropping query parameters or scrolling", async () => {
        window.history.replaceState({}, "", "/budget?period=monthly#items");
        const scroll = vi.spyOn(window, "scrollTo");
        await render();
        expect(
            container.querySelector('[aria-selected="true"]')?.textContent,
        ).toBe("Items");
        expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe(
            "Budget items",
        );
        await click("Overview");
        expect(
            window.location.pathname +
                window.location.search +
                window.location.hash,
        ).toBe("/budget?period=monthly#overview");
        expect(scroll).not.toHaveBeenCalled();
    });

    it("restores the previous and next views with actual browser history", async () => {
        await render();
        await click("Items");
        await click("Overview");
        await traverse("back");
        expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe(
            "Budget items",
        );
        await traverse("back");
        expect(window.location.hash).toBe("");
        expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe(
            "Budget overview",
        );
        await traverse("forward");
        expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe(
            "Budget items",
        );
    });

    it.each(["#unknown", "#%E0%A4%A", "#toString"])(
        "falls back safely for an invalid hash %s",
        async (hash) => {
            window.history.replaceState({}, "", `/budget${hash}`);
            await render();
            expect(
                container.querySelector('[aria-selected="true"]')?.textContent,
            ).toBe("Overview");
        },
    );

    it("follows direct hash changes without writing another history entry", async () => {
        await render();
        const push = vi.spyOn(window.history, "pushState");
        await act(async () => {
            await new Promise<void>((resolve) => {
                window.addEventListener("hashchange", () => resolve(), {
                    once: true,
                });
                window.location.hash = "items";
            });
        });
        expect(
            container.querySelector('[aria-selected="true"]')?.textContent,
        ).toBe("Items");
        expect(push).not.toHaveBeenCalled();
    });

    it("hydrates the server default before restoring the client hash without mismatches", async () => {
        window.history.replaceState({}, "", "/budget#items");
        container.innerHTML = renderToString(<BudgetTabs />);
        expect(
            container.querySelector('[aria-selected="true"]')?.textContent,
        ).toBe("Overview");
        const onRecoverableError = vi.fn();
        await act(async () => {
            root = hydrateRoot(container, <BudgetTabs />, {
                onRecoverableError,
            });
        });
        expect(
            container.querySelector('[aria-selected="true"]')?.textContent,
        ).toBe("Items");
        expect(onRecoverableError).not.toHaveBeenCalled();
    });

    it("uses tab hashes before legacy income query parameters and keeps record hashes working", async () => {
        window.history.replaceState(
            {},
            "",
            "/income?section=rental#employment",
        );
        await render(<IncomeTabs />);
        expect(container.querySelector("output")?.textContent).toBe(
            "employment:1",
        );
        await act(async () =>
            writeLocation("/income?section=rental#employment-record-id"),
        );
        expect(container.querySelector("output")?.textContent).toBe(
            "employment:1",
        );
        await act(async () => writeLocation("/income?section=rental"));
        expect(container.querySelector("output")?.textContent).toBe("rental:1");
    });

    it("respects a standalone modal's initial income section", async () => {
        window.history.replaceState({}, "", "/income/rental/new");
        await render(<IncomeTabs initialSection="rental" />);
        expect(container.querySelector("output")?.textContent).toBe("rental:1");
    });

    it("resets collection pagination on click and browser history tab changes", async () => {
        window.history.replaceState({}, "", "/income#employment");
        await render(<IncomeTabs />);
        await click("Next page");
        expect(container.querySelector("output")?.textContent).toBe(
            "employment:2",
        );
        await click("Rental");
        expect(container.querySelector("output")?.textContent).toBe("rental:1");
        await click("Next page");
        await traverse("back");
        expect(container.querySelector("output")?.textContent).toBe(
            "employment:1",
        );
        await click("Next page");
        await traverse("forward");
        expect(container.querySelector("output")?.textContent).toBe("rental:1");
    });
});
