import { expect, it } from "vitest";
import { buttonVariants } from "../components/button.variants";
import { transformIcons } from "./icons";

it("retains expression props and imports still used by the preview", () => {
    const preview = transformIcons(
        `import { IconPlaceholder } from "./icon-placeholder"
import { IconCheck, IconX } from "@tabler/icons-react"
const example = <>
    <IconPlaceholder lucide="Check" tabler="IconCheck" strokeWidth={2} {...props} />
    <IconPlaceholder lucide="X" tabler="IconX" aria-hidden />
    <IconPlaceholder tabler="IconSearch" />
    <IconCheck />
</>`,
        "lucide",
    );

    expect(preview).toContain("<Check strokeWidth={2} {...props} />");
    expect(preview).toContain("<X aria-hidden />");
    expect(preview).toContain(
        'import { IconPlaceholder } from "./icon-placeholder"',
    );
    expect(preview).toContain(
        'import { IconCheck } from "@tabler/icons-react"',
    );
    expect(preview).not.toContain("IconX");
});

it("adds only missing icon imports after a complete commented line", () => {
    const preview = transformIcons(
        `import { IconPlaceholder } from "./icon-placeholder"
import { IconCheck } from "@tabler/icons-react"
import { useId } from "react" // needed
const example = <><IconPlaceholder tabler="IconCheck" /><IconPlaceholder tabler="IconX" /></>`,
        "tabler",
    );

    expect(preview).not.toContain("IconPlaceholder");
    expect(preview.match(/import \{ IconCheck \}/g)).toHaveLength(1);
    expect(preview).toContain("// needed\nimport { IconX }");
    expect(preview).toContain("<><IconCheck /><IconX /></>");
});

it("preserves icon dimensions on square and circular buttons", () => {
    for (const shape of ["square", "circle"] as const) {
        expect(buttonVariants({ shape, size: "icon" })).toContain("size-9");
        const small = buttonVariants({ shape, size: "icon-sm" });

        expect(small).toContain("size-6.5");
        expect(small).not.toContain("size-9");
    }
});
