import { CsvViewer } from "@repo/design-system/components/extend/csv-viewer";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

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
