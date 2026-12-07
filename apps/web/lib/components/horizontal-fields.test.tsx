import { publicInstanceConfig } from "@repo/database/instance-config/resolve";
import { instanceConfigFields } from "@repo/database/instance-config/schema";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ConfigField } from "../../app/components/settings/application/config-field";
import { ConfigSection } from "../../app/components/settings/application/config-section";
import { CONFIG_SECTIONS } from "../../app/components/settings/application/config-sections";
import { FormCheckbox } from "../../app/components/wealth/forms/form-checkbox";
import { NumberField } from "../../app/components/wealth/forms/number-field";

vi.mock("../../app/components/settings/application/version-status", () => ({
    VersionStatus: () => <p>Installed version</p>,
}));

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

function configState() {
    return publicInstanceConfig(
        {
            version: 1,
            updated_at: "2026-10-23T00:00:00Z",
            values: instanceConfigFields.parse({}),
        },
        {},
    );
}

function labelledControl(label: string) {
    const element = [...container.querySelectorAll("label")].find((item) =>
        item.textContent?.startsWith(label),
    );
    const control = element && document.getElementById(element.htmlFor);
    if (!control) throw new Error(`Missing control for ${label}`);

    return control;
}

it("renders every application setting as a labelled list row with connected hints", async () => {
    const sections = Object.values(CONFIG_SECTIONS).flat();
    await act(async () =>
        root.render(
            <form>
                {sections.map((section) => (
                    <ConfigSection
                        key={section.title}
                        section={section}
                        state={configState()}
                        draft={{}}
                        busy={false}
                        encryptionReady
                        onChange={vi.fn()}
                        dirty={false}
                        generateKeys={async () => {}}
                    />
                ))}
            </form>,
        ),
    );
    const lists = [...container.querySelectorAll("section > ul")];
    expect(lists).toHaveLength(sections.length);
    for (const list of lists) {
        expect(
            [...list.children].every((child) => child.tagName === "LI"),
        ).toBe(true);
        expect(list.querySelector("li li")).toBeNull();
    }
    for (const field of sections.flatMap((section) => section.fields)) {
        if (field.kind === "required") continue;
        const control = labelledControl(field.label);
        const row = control.closest("li");
        expect(row?.parentElement?.tagName).toBe("UL");
        if (!field.hint) continue;
        const ids = control.getAttribute("aria-describedby")?.split(" ") ?? [];
        expect(
            ids.some((id) =>
                document
                    .getElementById(id)
                    ?.textContent?.includes(field.hint ?? ""),
            ),
        ).toBe(true);
    }
});

it("keeps timezone descriptions singular and overridden controls disabled", async () => {
    const state = configState();
    state.overrides.timezone = true;
    await act(async () =>
        root.render(
            <ul>
                <ConfigField
                    definition={{
                        key: "timezone",
                        kind: "timezone",
                        label: "Time zone",
                    }}
                    state={state}
                    draft={{}}
                    busy={false}
                    encryptionReady
                    orientation="horizontal"
                    onChange={vi.fn()}
                />
            </ul>,
        ),
    );
    const control = labelledControl("Time zone");
    expect(control).toBeInstanceOf(HTMLButtonElement);
    expect((control as HTMLButtonElement).disabled).toBe(true);
    const description = document.getElementById(
        control.getAttribute("aria-describedby") ?? "",
    );
    expect(description?.textContent).toContain("Managed by");
    expect(container.querySelectorAll("p")).toHaveLength(1);
});

it("lets a horizontal checkbox be toggled through its label and submitted", async () => {
    const changed = vi.fn();
    await act(async () =>
        root.render(
            <form>
                <ul>
                    <FormCheckbox
                        label="Enabled"
                        name="enabled"
                        hint="Enable this option."
                        orientation="horizontal"
                        onCheckedChange={changed}
                    />
                </ul>
            </form>,
        ),
    );
    const label = container.querySelector("label");
    const form = container.querySelector("form");
    if (!label || !form) throw new Error("Missing checkbox form");
    await act(async () => label.click());
    expect(changed).toHaveBeenCalledWith(true, expect.anything());
    expect(new FormData(form).get("enabled")).toBe("on");
    expect(
        labelledControl("Enabled").getAttribute("aria-describedby"),
    ).toBeTruthy();
});

it("keeps existing inline checkbox labels working without adding a second label", async () => {
    const changed = vi.fn();
    await act(async () =>
        root.render(
            <label htmlFor="inline-enabled">
                <FormCheckbox
                    id="inline-enabled"
                    label="Enabled"
                    onCheckedChange={changed}
                />
                Enabled
            </label>,
        ),
    );
    expect(container.querySelectorAll("label")).toHaveLength(1);
    await act(async () => container.querySelector("label")?.click());
    expect(changed).toHaveBeenCalledWith(true, expect.anything());
});

it("preserves formatted number input and change notifications in a horizontal row", async () => {
    const changed = vi.fn();
    await act(async () =>
        root.render(
            <ul>
                <NumberField
                    label="Limit"
                    name="limit"
                    defaultValue={1200}
                    decimals={0}
                    orientation="horizontal"
                    hint="Maximum requests."
                    onValueChange={changed}
                />
            </ul>,
        ),
    );
    const input = labelledControl("Limit") as HTMLInputElement;
    expect(input.value).toBe("1,200");
    expect(input.getAttribute("orientation")).toBeNull();
    await act(async () => {
        input.value = "2,000";
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(changed).toHaveBeenCalledWith("2000");
});
