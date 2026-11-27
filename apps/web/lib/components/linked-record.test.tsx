import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { useLinkedRecord } from "../wealth/use-linked-record";

let root: Root, container: HTMLDivElement;
const scroll = vi.fn();
const onPage = vi.fn();
function Collection({
    ready = true,
    page = 1,
    hasMore = false,
    id,
    highlightDurationMs,
}: {
    ready?: boolean;
    page?: number;
    hasMore?: boolean;
    id?: string;
    highlightDurationMs?: number;
}) {
    const missing = useLinkedRecord({
        prefix: "account",
        ready,
        pagination: { page, hasMore },
        onPage,
        highlightDurationMs,
    });

    return (
        <>
            <div id={id} tabIndex={-1}>
                Record
            </div>
            {missing && <p>Missing record</p>}
        </>
    );
}
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    HTMLElement.prototype.scrollIntoView = scroll;
});
beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/accounts#account-saver");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
});
it("waits for fetched content, then scrolls and focuses the record only once", async () => {
    await act(async () => root.render(<Collection ready={false} />));
    expect(scroll).not.toHaveBeenCalled();
    expect(onPage).not.toHaveBeenCalled();
    await act(async () => root.render(<Collection id="account-saver" />));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe("account-saver");
    expect(document.activeElement?.hasAttribute("data-linked-record")).toBe(
        true,
    );
    await act(async () => root.render(<Collection id="account-saver" />));
    expect(scroll).toHaveBeenCalledTimes(1);
});
it("seeks a record on later pages and stops after finding it", async () => {
    await act(async () => root.render(<Collection hasMore />));
    expect(onPage).toHaveBeenCalledWith(2);
    await act(async () =>
        root.render(<Collection page={2} id="account-saver" />),
    );
    expect(onPage).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledTimes(1);
});
it("reports removed records at the end of the collection without repeating requests", async () => {
    await act(async () => root.render(<Collection />));
    expect(container.textContent).toContain("Missing record");
    expect(onPage).not.toHaveBeenCalled();
});
it("searches earlier pages once when navigation starts at the end of the collection", async () => {
    await act(async () => root.render(<Collection page={3} />));
    await act(async () => root.render(<Collection page={3} />));
    expect(onPage.mock.calls).toEqual([[1]]);
    expect(container.textContent).not.toContain("Missing record");

    await act(async () => root.render(<Collection page={1} hasMore />));
    expect(onPage.mock.calls).toEqual([[1], [2]]);
    await act(async () => root.render(<Collection page={2} hasMore />));
    expect(onPage.mock.calls).toEqual([[1], [2]]);
    expect(container.textContent).toContain("Missing record");
});
it("focuses an earlier page's record after navigating from a later page", async () => {
    await act(async () => root.render(<Collection page={2} />));
    expect(onPage.mock.calls).toEqual([[1]]);
    await act(async () =>
        root.render(<Collection page={1} hasMore id="account-saver" />),
    );
    expect(document.activeElement?.id).toBe("account-saver");
    expect(container.textContent).not.toContain("Missing record");
    expect(onPage.mock.calls).toEqual([[1]]);
});
it("decodes the record id without treating reserved characters as selectors", async () => {
    window.history.replaceState(
        null,
        "",
        "/accounts#account-bank%2Faccount%20%231",
    );
    await act(async () =>
        root.render(<Collection id="account-bank/account #1" />),
    );
    expect(document.activeElement?.id).toBe("account-bank/account #1");
    expect(onPage).not.toHaveBeenCalled();
});
it("clears the previous highlight when the hash is removed", async () => {
    await act(async () => root.render(<Collection id="account-saver" />));
    await act(async () => {
        window.history.replaceState(null, "", "/accounts");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(container.querySelector("[data-linked-record]")).toBeNull();
});
it("starts the temporary highlight only after an asynchronously loaded target mounts", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () =>
        root.render(<Collection ready={false} highlightDurationMs={500} />),
    );
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => vi.advanceTimersByTime(1000));
    await act(async () =>
        root.render(
            <Collection id="account-saver" highlightDurationMs={500} />,
        ),
    );
    const record = document.getElementById("account-saver");
    expect(record?.hasAttribute("data-linked-record")).toBe(true);
    expect(
        record?.style.getPropertyValue("--linked-record-highlight-duration"),
    ).toBe("500ms");
    expect(scroll).toHaveBeenCalledWith({ block: "center" });
    expect(document.activeElement).toBe(record);

    await act(async () => vi.advanceTimersByTime(250));
    await act(async () =>
        root.render(
            <Collection id="account-saver" highlightDurationMs={500} />,
        ),
    );
    await act(async () => vi.advanceTimersByTime(249));
    expect(record?.hasAttribute("data-linked-record")).toBe(true);
    await act(async () => vi.advanceTimersByTime(1));
    expect(record?.hasAttribute("data-linked-record")).toBe(false);
    expect(
        record?.style.getPropertyValue("--linked-record-highlight-duration"),
    ).toBe("");
    expect(document.activeElement).toBe(record);
    expect(scroll).toHaveBeenCalledTimes(1);
});
it("keeps seeking later pages without starting the highlight while fetching", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () =>
        root.render(<Collection hasMore highlightDurationMs={500} />),
    );
    expect(onPage).toHaveBeenLastCalledWith(2);
    await act(async () =>
        root.render(
            <Collection
                page={2}
                ready={false}
                hasMore
                highlightDurationMs={500}
            />,
        ),
    );
    expect(onPage).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    await act(async () =>
        root.render(<Collection page={2} hasMore highlightDurationMs={500} />),
    );
    expect(onPage).toHaveBeenLastCalledWith(3);
    await act(async () =>
        root.render(
            <Collection
                page={3}
                id="account-saver"
                highlightDurationMs={500}
            />,
        ),
    );
    expect(onPage).toHaveBeenCalledTimes(2);
    expect(document.activeElement?.id).toBe("account-saver");
    await act(async () => vi.advanceTimersByTime(0));
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => vi.advanceTimersByTime(500));
    expect(container.querySelector("[data-linked-record]")).toBeNull();
});
it("can focus and highlight the same account again after another navigation event", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () =>
        root.render(
            <Collection id="account-saver" highlightDurationMs={500} />,
        ),
    );
    await act(async () => vi.advanceTimersByTime(500));
    await act(async () =>
        window.dispatchEvent(new HashChangeEvent("hashchange")),
    );
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(document.activeElement?.hasAttribute("data-linked-record")).toBe(
        true,
    );
    await act(async () => vi.advanceTimersByTime(500));
    expect(container.querySelector("[data-linked-record]")).toBeNull();
});
it("cancels a temporary highlight when the hash is removed", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () =>
        root.render(
            <Collection id="account-saver" highlightDurationMs={500} />,
        ),
    );
    await act(async () => vi.advanceTimersByTime(0));
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => {
        window.history.replaceState(null, "", "/accounts");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(container.querySelector("[data-linked-record]")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
});
it("removes temporary highlights and pending timers when the collection unmounts", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () =>
        root.render(
            <StrictMode>
                <Collection id="account-saver" highlightDurationMs={500} />
            </StrictMode>,
        ),
    );
    const record = document.getElementById("account-saver");
    expect(record?.hasAttribute("data-linked-record")).toBe(true);
    await act(async () => vi.advanceTimersByTime(0));
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => root.render(null));
    await act(async () => vi.advanceTimersByTime(0));
    expect(record?.hasAttribute("data-linked-record")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    await act(async () =>
        window.dispatchEvent(new HashChangeEvent("hashchange")),
    );
    expect(vi.getTimerCount()).toBe(0);
});
it("preserves persistent highlighting for collections that do not opt in", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => root.render(<Collection id="account-saver" />));
    await act(async () => vi.advanceTimersByTime(1000));
    expect(document.activeElement?.hasAttribute("data-linked-record")).toBe(
        true,
    );
    expect(vi.getTimerCount()).toBe(0);
});
it.each(["", "#property-saver", "#account-%E0%A4%A"])(
    "ignores unrelated or malformed hashes: %s",
    async (hash) => {
        window.history.replaceState(null, "", `/accounts${hash}`);
        await act(async () => root.render(<Collection hasMore />));
        expect(scroll).not.toHaveBeenCalled();
        expect(onPage).not.toHaveBeenCalled();
        expect(container.textContent).not.toContain("Missing record");
    },
);
