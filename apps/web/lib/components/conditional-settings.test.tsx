import { publicInstanceConfig } from "@repo/database/instance-config/resolve";
import {
    type InstanceConfig,
    instanceConfigFields,
} from "@repo/database/instance-config/schema";
import { Tabs } from "@repo/design-system/components/tabs";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ConfigField } from "../../app/components/settings/application/config-field";
import { resolveConfigFieldState } from "../../app/components/settings/application/config-field-state";
import { InstanceConfigForm } from "../../app/components/settings/application/instance-config-form";
import {
    AppFormProvider,
    useAppForm,
} from "../../app/components/wealth/forms/form-state";

const mutation = vi.hoisted(() => ({
    isPending: false,
    reset: vi.fn(),
    mutateAsync: vi.fn(),
}));
vi.mock("@/lib/instance-config/client", () => ({
    useInstanceConfigMutation: () => mutation,
}));

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

function configState(values: Partial<InstanceConfig> = {}) {
    return publicInstanceConfig(
        {
            version: 1,
            updated_at: "2026-10-23T00:00:00Z",
            values: instanceConfigFields.parse(values),
        },
        {},
    );
}

it("indents child settings across field types without indenting the parent or disabling controls", async () => {
    const onChange = vi.fn();
    const state = configState({ country: "AU", region: "WA" });
    await act(async () =>
        root.render(
            <ul>
                {(
                    [
                        { key: "country", label: "Country", kind: "country" },
                        {
                            key: "region",
                            label: "Region",
                            kind: "region",
                            childOf: "country",
                        },
                        {
                            key: "instance_name",
                            label: "Name",
                            childOf: "country",
                        },
                        {
                            key: "redbark_api_key",
                            label: "Key",
                            childOf: "country",
                        },
                        {
                            key: "is_version_check_enabled",
                            label: "Check versions",
                            kind: "toggle",
                            childOf: "country",
                        },
                        {
                            key: "is_redbark_api_enabled",
                            label: "Redbark",
                            kind: "required",
                            childOf: "country",
                        },
                    ] as const
                ).map((definition) => (
                    <ConfigField
                        key={definition.key}
                        definition={definition}
                        state={state}
                        draft={{}}
                        busy={false}
                        encryptionReady
                        onChange={onChange}
                        orientation="horizontal"
                    />
                ))}
            </ul>,
        ),
    );
    const rows = container.querySelectorAll("ul > li");
    expect(rows).toHaveLength(6);
    const childIndent =
        "sm:data-[orientation=horizontal]:[&_[data-slot=field-layout]]:pl-6!";
    expect(rows[0].classList.contains(childIndent)).toBe(false);
    for (const row of [...rows].slice(1)) {
        expect(row.classList.contains(childIndent)).toBe(true);
    }
    await toggle("Check versions");
    expect(onChange).toHaveBeenCalledWith("is_version_check_enabled", false);
});

async function renderSettings(values: Partial<InstanceConfig> = {}) {
    const state = configState(values);
    mutation.mutateAsync.mockResolvedValue(state);
    await act(async () =>
        root.render(
            <Tabs defaultValue="network">
                <InstanceConfigForm
                    state={state}
                    tab="network"
                    setTab={vi.fn()}
                    reload={async () => state}
                    generatePushKeys={async () => null}
                    encryptionReady
                />
            </Tabs>,
        ),
    );
}

it("shows and requires DNS lifetimes when caching is enabled", async () => {
    await renderSettings();
    const minimum = container.querySelector<HTMLInputElement>(
        '[name="network_dns_cache_min_ttl"]',
    );
    expect(minimum).not.toBeNull();
    expect(minimum?.required).toBe(true);
});

it("writes the selected currency code to the settings draft", async () => {
    const onChange = vi.fn();
    await act(async () =>
        root.render(
            <ConfigField
                definition={{
                    key: "currency",
                    label: "Currency",
                    kind: "currency",
                }}
                state={configState({ currency: "AUD" })}
                draft={{}}
                busy={false}
                encryptionReady
                onChange={onChange}
            />,
        ),
    );

    const trigger =
        container.querySelector<HTMLButtonElement>('[role="combobox"]');
    if (!trigger) throw new Error("Missing currency selector");
    await act(async () => trigger.click());

    const option = [
        ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find(
        (item) =>
            item.querySelector('[data-slot="currency-code"]')?.textContent ===
            "USD",
    );
    if (!option) throw new Error("Missing USD option");
    await act(async () => {
        option.dispatchEvent(
            new PointerEvent("pointerdown", {
                bubbles: true,
                pointerType: "mouse",
            }),
        );
        option.click();
    });

    expect(onChange).toHaveBeenCalledWith("currency", "USD");
});

async function toggle(label: string) {
    const element = [...container.querySelectorAll("label")].find((item) =>
        item.textContent?.trim().startsWith(label),
    );
    const control = element && document.getElementById(element.htmlFor);
    if (!control) throw new Error(`Missing ${label} toggle`);
    await act(async () => control.click());
}

function input(name: string) {
    const control = container.querySelector<HTMLInputElement>(
        `input[name="${name}"]`,
    );
    if (!control) throw new Error(`Missing ${name} field`);

    return control;
}

async function fill(name: string, value: string) {
    const control = input(name);
    const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
    )?.set;
    if (!setter) throw new Error("Missing input value setter");
    await act(async () => {
        setter.call(control, value);
        control.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

async function submit() {
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing settings form");
    await act(async () =>
        form.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
}

it("updates visibility from unsaved checkbox changes and restores the draft when shown again", async () => {
    await renderSettings();
    await fill("network_dns_cache_min_ttl", "120");
    await toggle("Cache DNS lookups");
    expect(
        container.querySelector('[name="network_dns_cache_min_ttl"]'),
    ).toBeNull();
    expect(
        container.querySelector('[name="network_dns_cache_max_ttl"]'),
    ).toBeNull();
    await toggle("Cache DNS lookups");
    expect(input("network_dns_cache_min_ttl").value).toBe("120");
    expect(input("network_dns_cache_min_ttl").required).toBe(true);
});

it("hides custom resolvers when disabled and IPv6 resolvers in IPv4-only mode", async () => {
    await renderSettings({ is_network_use_custom_dns_resolver: false });
    expect(
        container.querySelector(
            '[name="network_custom_dns_resolver_ipv4_primary"]',
        ),
    ).toBeNull();
    await toggle("Use custom DNS resolvers");
    expect(input("network_custom_dns_resolver_ipv4_primary").required).toBe(
        true,
    );
    expect(input("network_custom_dns_resolver_ipv4_secondary").required).toBe(
        false,
    );
    expect(input("network_custom_dns_resolver_ipv6_primary").required).toBe(
        true,
    );
    await toggle("Use IPv4 only");
    expect(
        container.querySelector(
            '[name="network_custom_dns_resolver_ipv6_primary"]',
        ),
    ).toBeNull();
    expect(
        container.querySelector(
            '[name="network_custom_dns_resolver_ipv6_secondary"]',
        ),
    ).toBeNull();
    expect(input("network_custom_dns_resolver_ipv4_primary").required).toBe(
        true,
    );
});

it("clears hidden required errors and saves only active edits without erasing stored values", async () => {
    await renderSettings();
    await fill("network_dns_cache_min_ttl", "");
    await submit();
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    expect(
        input("network_dns_cache_min_ttl").getAttribute("aria-invalid"),
    ).toBe("true");
    await toggle("Cache DNS lookups");
    await submit();
    expect(mutation.mutateAsync).toHaveBeenCalledExactlyOnceWith({
        version: 1,
        values: { is_network_use_dns_cache: false },
    });
});

it("does not validate or send an invalid IPv6 draft after choosing IPv4 only", async () => {
    await renderSettings();
    await fill("network_custom_dns_resolver_ipv6_primary", "unfinished");
    await toggle("Use IPv4 only");
    await submit();
    expect(mutation.mutateAsync).toHaveBeenCalledExactlyOnceWith({
        version: 1,
        values: { is_network_force_ipv4_resolution: true },
    });
});

it("uses server overrides for conditions and distinguishes false from an absent draft", () => {
    const state = configState();
    const definition = {
        key: "network_dns_cache_min_ttl",
        label: "Minimum TTL",
        requiredIfKeyIsTrue: "is_network_use_dns_cache",
    } as const;
    expect(resolveConfigFieldState(definition, state, {})).toEqual({
        hidden: false,
        required: true,
    });
    expect(
        resolveConfigFieldState(definition, state, {
            is_network_use_dns_cache: false,
        }),
    ).toEqual({ hidden: false, required: false });
    state.overrides.is_network_use_dns_cache = true;
    expect(
        resolveConfigFieldState(definition, state, {
            is_network_use_dns_cache: false,
        }),
    ).toEqual({ hidden: false, required: true });
});

it("applies conditions to secret fields and lets configured credentials remain blank", async () => {
    const state = configState({ openai_api_key: "saved-test-key" });
    const definition = {
        key: "openai_api_key",
        label: "OpenAI key",
        requiredIfKeyIsTrue: "is_openai_api_enabled",
        hideIfKeyIsFalse: "is_openai_api_enabled",
    } as const;
    const props = {
        definition,
        state,
        busy: false,
        encryptionReady: true,
        onChange: vi.fn(),
    };
    await act(async () => root.render(<ConfigField {...props} draft={{}} />));
    expect(container.querySelector("input")).toBeNull();
    await act(async () =>
        root.render(
            <ConfigField {...props} draft={{ is_openai_api_enabled: true }} />,
        ),
    );
    expect(input("openai_api_key").required).toBe(false);
    expect(input("openai_api_key").value).toBe("");
    const emptyState = configState();
    await act(async () =>
        root.render(
            <ConfigField
                {...props}
                state={emptyState}
                draft={{ is_openai_api_enabled: true }}
            />,
        ),
    );
    expect(input("openai_api_key").required).toBe(true);
});

function RequiredOnlyForm({ saved }: { saved: () => void }) {
    const [draft, setDraft] = useState<Partial<InstanceConfig>>({});
    const form = useAppForm();
    const props = {
        state: configState(),
        draft,
        busy: false,
        encryptionReady: true,
        onChange: (
            key: keyof InstanceConfig,
            value: string | number | boolean | undefined,
        ) => setDraft((previous) => ({ ...previous, [key]: value })),
    };

    return (
        <AppFormProvider form={form}>
            <form noValidate onSubmit={form.methods.handleSubmit(saved)}>
                <ConfigField
                    {...props}
                    definition={{
                        key: "is_network_use_dns_cache",
                        label: "Require URL",
                        kind: "toggle",
                    }}
                />
                <ConfigField
                    {...props}
                    definition={{
                        key: "instance_url",
                        label: "URL",
                        requiredIfKeyIsTrue: "is_network_use_dns_cache",
                    }}
                />
            </form>
        </AppFormProvider>
    );
}

it("clears a required error when its condition changes without hiding the field", async () => {
    const saved = vi.fn();
    await act(async () => root.render(<RequiredOnlyForm saved={saved} />));
    await submit();
    expect(input("instance_url").getAttribute("aria-invalid")).toBe("true");
    await toggle("Require URL");
    expect(input("instance_url").required).toBe(false);
    expect(input("instance_url").getAttribute("aria-invalid")).toBeNull();
    await submit();
    expect(saved).toHaveBeenCalledOnce();
    const control = input("instance_url");
    await toggle("Require URL");
    expect(input("instance_url")).toBe(control);
    expect(control.required).toBe(true);
    expect(control.getAttribute("aria-invalid")).toBe("true");
    await submit();
    expect(saved).toHaveBeenCalledOnce();
});
