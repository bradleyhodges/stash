import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { AssetCard } from "../../app/components/wealth/assets/asset-card";
import { PropertyCoverDialog } from "../../app/components/wealth/assets/property-cover-dialog";
import { PROPERTY_PHOTO_MAX_BYTES } from "../wealth/property-cover";
import type { Asset } from "../wealth/types";

const save = vi.hoisted(() => vi.fn());
vi.mock("../wealth/property-cover-client", () => ({
    usePropertyCover: () => save,
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("@/env", () => ({ env: {} }));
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
    vi.mocked(URL.revokeObjectURL).mockClear();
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
it("keeps a replacement picker available and can clear the replacement without removing the saved photo", async () => {
    await open();
    const input =
        document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input?.disabled).toBe(false);
    expect(input?.accept).toBe("image/jpeg,image/png,image/webp");
    const photo = new File(["new pixels"], "replacement.webp", {
        type: "image/webp",
    });
    await choose(photo);
    expect(button("Save").disabled).toBe(false);
    expect(document.querySelector('img[src="blob:preview"]')).not.toBeNull();
    const clear = document.querySelector<HTMLButtonElement>(
        '[aria-label="Remove file"]',
    );
    expect(clear).not.toBeNull();
    await act(async () => clear?.click());
    expect(button("Save").disabled).toBe(true);
    expect(document.querySelector("img")?.getAttribute("src")).toContain(
        asset.coverPhotoUrl,
    );
    expect(save).not.toHaveBeenCalled();
    await choose(photo);
    await act(async () => button("Save").click());
    expect(save).toHaveBeenCalledWith("home", photo);
});
it("clears a new photo and permits selecting the same file again", async () => {
    await open({ ...asset, coverPhotoUrl: null });
    const photo = new File(["pixels"], "house.png", { type: "image/png" });
    await choose(photo);
    await act(async () => button("Clear selection").click());
    expect(document.querySelector("img")).toBeNull();
    expect(button("Save").disabled).toBe(true);
    expect(
        document.querySelector<HTMLInputElement>('input[type="file"]')
            ?.disabled,
    ).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
    await choose(photo);
    expect(button("Save").disabled).toBe(false);
    expect(document.body.textContent).toContain("house.png");
});
it("accepts a photo at the 4 MB limit and rejects larger or empty files", async () => {
    await open({ ...asset, coverPhotoUrl: null });
    const photo = new File(
        [new Uint8Array(PROPERTY_PHOTO_MAX_BYTES)],
        "large.jpg",
        { type: "image/jpeg" },
    );
    await choose(photo);
    expect(button("Save").disabled).toBe(false);
    await choose(
        new File(
            [new Uint8Array(PROPERTY_PHOTO_MAX_BYTES + 1)],
            "too-large.jpg",
            { type: "image/jpeg" },
        ),
    );
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
        "4 MB",
    );
    expect(button("Save").disabled).toBe(true);
    await choose(new File([], "empty.png", { type: "image/png" }));
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
        "empty",
    );
    expect(button("Save").disabled).toBe(true);
    expect(save).not.toHaveBeenCalled();
    await choose(photo);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(button("Save").disabled).toBe(false);
});
it("supports replacing a saved photo by dropping a valid image", async () => {
    await open();
    const input =
        document.querySelector<HTMLInputElement>('input[type="file"]');
    const dropzone = input?.parentElement;
    if (!dropzone) throw new Error("Missing photo drop area");
    const photo = new File(["pixels"], "dropped.png", { type: "image/png" });
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: { files: [photo] } });
    await act(async () => dropzone.dispatchEvent(drop));
    expect(document.body.textContent).toContain("dropped.png");
    expect(button("Save").disabled).toBe(false);
    await act(async () => button("Save").click());
    expect(save).toHaveBeenCalledWith("home", photo);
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
