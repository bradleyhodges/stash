import {
    Item,
    ItemGroup,
    ItemSeparator,
} from "@repo/design-system/components/item";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

it("gives grouped controls list semantics and excludes separators from the item count", () => {
    const root = document.createElement("div");
    root.innerHTML = renderToStaticMarkup(
        <ItemGroup aria-label="Actions">
            <>
                <Item>First</Item>
                <ItemSeparator />
                <Item render={<button type="button" />}>Second</Item>
            </>
            <li>Third</li>
        </ItemGroup>,
    );

    const list = root.querySelector("ul");
    expect(list?.getAttribute("aria-label")).toBe("Actions");
    expect(
        list?.querySelectorAll(":scope > li:not([role=presentation])"),
    ).toHaveLength(3);
    expect(
        list?.querySelector("li[role=presentation] > [role=separator]"),
    ).toBeTruthy();
    expect(list?.querySelector("li > button")?.textContent).toBe("Second");
    expect(list?.querySelector("li li")).toBeNull();
});

it("preserves the public div ref, event target and group layout options", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    const ref = createRef<HTMLDivElement>();
    let clicked: HTMLDivElement | undefined;
    try {
        await act(async () =>
            root.render(
                <ItemGroup
                    ref={ref}
                    id="actions"
                    className="custom-layout"
                    onClick={(event) => {
                        clicked = event.currentTarget;
                    }}
                >
                    <Item>Action</Item>
                    <ItemSeparator />
                </ItemGroup>,
            ),
        );

        const group = container.querySelector("#actions");
        expect(ref.current).toBeInstanceOf(HTMLDivElement);
        expect(ref.current).toBe(group);
        expect(group?.classList.contains("custom-layout")).toBe(true);
        ref.current?.click();
        expect(clicked).toBe(ref.current);

        const divider = group?.querySelector("[data-slot=item-separator]");
        expect(divider?.classList.contains("my-2")).toBe(true);
        expect(divider?.parentElement?.classList.contains("flow-root")).toBe(
            true,
        );
    } finally {
        await act(async () => root.unmount());
    }
});
