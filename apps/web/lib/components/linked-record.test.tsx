import { act } from "react";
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
}: {
    ready?: boolean;
    page?: number;
    hasMore?: boolean;
    id?: string;
}) {
    const missing = useLinkedRecord({
        prefix: "account",
        ready,
        pagination: { page, hasMore },
        onPage,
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
