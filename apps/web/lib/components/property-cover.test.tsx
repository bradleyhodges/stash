import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { AssetCard } from "../../app/components/wealth/asset-card";
import { PropertyCoverDialog } from "../../app/components/wealth/property-cover";
import type { Asset } from "../wealth/types";

const save = vi.hoisted(() => vi.fn());
vi.mock("../wealth/property-cover-client", () => ({
    usePropertyCover: () => save,
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
const asset: Asset = {
    id: "home",
    kind: "property",
    name: "Family home",
    currency: "AUD",
    purchaseValue: 500_000,
    currentValue: 600_000,
    valuationDate: "2026-10-10",
    isPrimaryResidence: true,
    liabilityIds: [],
    coverPhotoUrl: "/api/properties/home/cover?v=old",
};
let root: Root, container: HTMLDivElement;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
});
beforeEach(() => {
    save.mockReset().mockResolvedValue(undefined);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function button(label: string) {
    const found = Array.from(document.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === label,
    );
    if (!found) throw new Error(`Missing button ${label}`);
    return found;
}
async function open(value = asset) {
    await act(async () => root.render(<PropertyCoverDialog asset={value} />));
    await act(async () =>
        button(
            value.coverPhotoUrl ? "Change photo" : "Add cover photo",
        ).click(),
    );
}
async function choose(file: File) {
    const input =
        document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("Missing file picker");
    Object.defineProperty(input, "files", {
        configurable: true,
        value: [file],
    });
    await act(async () =>
        input.dispatchEvent(new Event("change", { bubbles: true })),
    );
}
it("previews the selection and saves only when submitted", async () => {
    await open({ ...asset, coverPhotoUrl: null });
    expect(button("Save").disabled).toBe(true);
    const photo = new File(["pixels"], "house.jpg", { type: "image/jpeg" });
    await choose(photo);
    expect(document.querySelector('img[src="blob:preview"]')).not.toBeNull();
    expect(save).not.toHaveBeenCalled();
    await act(async () => button("Save").click());
    expect(save).toHaveBeenCalledWith("home", photo);
});
it("rejects invalid selections and lets users cancel without removing a cover", async () => {
    await open();
    await choose(new File(["svg"], "bad.svg", { type: "image/svg+xml" }));
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
        "JPEG",
    );
    expect(button("Save").disabled).toBe(true);
    await act(async () => button("Cancel").click());
    expect(save).not.toHaveBeenCalled();
});
it("stages removal, supports undo, and keeps failed saves open for retry", async () => {
    await open();
    await act(async () => button("Remove photo").click());
    expect(document.body.textContent).toContain("removed when you save");
    expect(save).not.toHaveBeenCalled();
    await act(async () => button("Undo").click());
    expect(button("Save").disabled).toBe(true);
    await act(async () => button("Remove photo").click());
    save.mockRejectedValueOnce(new Error("Storage unavailable"));
    await act(async () => button("Save").click());
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
        "Storage unavailable",
    );
    await act(async () => button("Save").click());
    expect(save).toHaveBeenLastCalledWith("home", null);
});
it("shows the cover on property cards and leaves other asset cards unchanged", async () => {
    await act(async () =>
        root.render(<AssetCard asset={asset} loans={[]} actions={null} />),
    );
    expect(container.querySelector("img")?.getAttribute("src")).toContain(
        asset.coverPhotoUrl,
    );
    expect(container.querySelector("img")?.getAttribute("alt")).toBe(
        "Cover photo of Family home",
    );
    await act(async () =>
        root.render(
            <AssetCard
                asset={{ ...asset, kind: "vehicle" }}
                loans={[]}
                actions={null}
            />,
        ),
    );
    expect(container.querySelector("img")).toBeNull();
});
