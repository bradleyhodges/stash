import { CodeBlockContent } from "@repo/design-system/components/code-block";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

it("preserves numbered line nodes when lines are inserted or highlighted", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    const lines = () =>
        Array.from(container.querySelectorAll('[data-slot="code-block-line"]'));

    try {
        await act(async () => {
            root.render(
                <CodeBlockContent lineNumbers>
                    {"repeat\n\nrepeat\n"}
                </CodeBlockContent>,
            );
        });
        const original = lines();
        expect(original).toHaveLength(3);

        await act(async () => {
            root.render(
                <CodeBlockContent
                    lineNumbers
                    highlightedLines={[
                        "new",
                        <strong key="repeat">repeat</strong>,
                    ]}
                >
                    {"new\nrepeat\n\nrepeat\n"}
                </CodeBlockContent>,
            );
        });

        const rendered = lines();
        expect(rendered).toHaveLength(4);
        expect(rendered[1]).toBe(original[0]);
        expect(rendered[2]).toBe(original[1]);
        expect(rendered[3]).toBe(original[2]);
        expect(rendered[1]?.querySelector("strong")?.textContent).toBe(
            "repeat",
        );
        expect(rendered[2]?.textContent).toBe("\n");
    } finally {
        await act(async () => root.unmount());
    }
});
