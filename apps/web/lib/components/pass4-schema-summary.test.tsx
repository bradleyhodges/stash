import { SchemaPropertySummary } from "@repo/design-system/components/extend/schema-property-summary";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

it.each([
    ["drag", "1.35fr"],
    ["preview", "1.25fr"],
] as const)(
    "preserves the %s summary's column sizing and property metadata",
    (variant, width) => {
        const root = document.createElement("div");
        root.innerHTML = renderToStaticMarkup(
            <SchemaPropertySummary
                property={{ key: "customer", description: "Customer details" }}
                typeBadge={<strong data-kind="object">Object</strong>}
                variant={variant}
                hasNestedEditor
            />,
        );
        const row = root.firstElementChild;
        expect(row?.className).toContain(`minmax(0,${width})`);
        expect(row?.className).toContain("bg-muted/20");
        expect(row?.children).toHaveLength(3);
        expect(row?.children[0].textContent).toBe("customer");
        expect(
            row?.children[1].querySelector('[data-kind="object"]')?.textContent,
        ).toBe("Object");
        expect(row?.children[2].textContent).toBe("Customer details");
    },
);

it.each([
    ["drag", "Describe what this field should extract."],
    ["preview", "Description"],
] as const)(
    "preserves the %s summary's empty-field copy without nested shading",
    (variant, description) => {
        const root = document.createElement("div");
        root.innerHTML = renderToStaticMarkup(
            <SchemaPropertySummary
                property={{ key: "", description: "" }}
                typeBadge={<span>String</span>}
                variant={variant}
                hasNestedEditor={false}
            />,
        );
        const row = root.firstElementChild;
        expect(row?.className).not.toContain("bg-muted/20");
        expect(row?.children[0].textContent).toBe("property_key");
        expect(row?.children[2].textContent).toBe(description);
    },
);

it("renders property keys and descriptions as text rather than markup", () => {
    const root = document.createElement("div");
    root.innerHTML = renderToStaticMarkup(
        <SchemaPropertySummary
            property={{
                key: "<img src=x>",
                description: "<script>example</script>",
            }}
            typeBadge={<span>String</span>}
            variant="preview"
            hasNestedEditor={false}
        />,
    );
    expect(root.querySelector("img, script")).toBeNull();
    expect(root.textContent).toContain("<img src=x>");
    expect(root.textContent).toContain("<script>example</script>");
});
