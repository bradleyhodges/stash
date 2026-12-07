import {
    Item,
    ItemGroup,
    ItemSeparator,
} from "@repo/design-system/components/item";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

it("gives grouped controls list semantics and excludes separators from the item count", () => {
    const root = document.createElement("div");
    root.innerHTML = renderToStaticMarkup(
        <ItemGroup aria-label="Actions">
            <Item>First</Item>
            <ItemSeparator />
            <Item render={<button type="button" />}>Second</Item>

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
