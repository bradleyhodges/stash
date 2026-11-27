import { CsvViewer } from "@repo/design-system/components/extend/csv-viewer";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const SelectionGrid = ({
    gridSelection,
}: {
    gridSelection: { current?: { cell: readonly number[] } };
}) => (
    <output data-testid="selected-cell">
        {gridSelection.current?.cell.join(",")}
    </output>
);

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.doUnmock(
        "../../../../packages/design-system/node_modules/@glideapps/glide-data-grid/dist/esm/index.js",
    );
});
it("replaces the loading spinner with an actionable error if grid code fails to load", async () => {
    vi.doMock(
        "../../../../packages/design-system/node_modules/@glideapps/glide-data-grid/dist/esm/index.js",
        () => {
            throw new Error("Chunk unavailable");
        },
    );
    await act(async () => root.render(<CsvViewer data={"Name,Amount\nA,1"} />));
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "Reload to try again",
    );
    expect(container.querySelector('[aria-label="Loading"]')).toBeNull();
});

it("selects the completed search's first match, follows navigation, and clears the grid selection", async () => {
    vi.doMock(
        "../../../../packages/design-system/node_modules/@glideapps/glide-data-grid/dist/esm/index.js",
        () => ({
            DataEditor: SelectionGrid,
        }),
    );
    await act(async () =>
        root.render(
            <CsvViewer
                search
                data={"Name,Comment\nTea,green\nCoffee,cold tea"}
            />,
        ),
    );
    const button = (label: string) => {
        const control = document.querySelector<HTMLButtonElement>(
            `button[aria-label="${label}"]`,
        );
        if (!control) throw new Error(`Missing ${label}`);
        return control;
    };
    await act(async () => button("Search CSV").click());
    const query = document.querySelector<HTMLInputElement>(
        'input[placeholder="Search CSV"]',
    );
    if (!query) throw new Error("Missing CSV search input");
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(query, "tea");
        query.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
        query.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        ),
    );
    const selected = () =>
        container.querySelector('[data-testid="selected-cell"]')?.textContent;
    expect(selected()).toBe("0,0");
    await act(async () => button("Next result").click());
    expect(selected()).toBe("1,1");
    await act(async () => button("Previous result").click());
    expect(selected()).toBe("0,0");
    const clear = [...document.querySelectorAll("button")].find(
        (control) => control.textContent === "Clear",
    );
    if (!clear) throw new Error("Missing clear search control");
    await act(async () => clear.click());
    expect(selected()).toBe("");
});
