import {
    SelectGroup,
    SelectSeparator,
} from "@repo/design-system/components/select";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { AccountSelectField } from "../../app/components/wealth/forms/account-select-field";

vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test-client-id",
        instanceName: "Stash",
    }),
}));

const accounts = [
    { id: "everyday", institutionLogo: "https://anz.com.au/logo.png" },
    { id: "saver", institutionLogo: "https://bankwest.com.au/logo.png" },
];
let root: Root;
let container: HTMLDivElement;
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

function AccountForm() {
    const [value, setValue] = useState("everyday");

    return (
        <form>
            <AccountSelectField
                label="Bank account"
                name="accountId"
                accounts={accounts}
                value={value}
                onValueChange={setValue}
            >
                <option value="">Not assigned</option>
                <option value="everyday">Everyday (AUD)</option>
                <option value="saver">Holiday savings (AUD)</option>
                <option value="archived" disabled>
                    Unavailable account
                </option>
            </AccountSelectField>
        </form>
    );
}
function trigger() {
    const element =
        container.querySelector<HTMLButtonElement>("[role=combobox]");
    if (!element) throw new Error("Account selector missing");

    return element;
}
function option(label: string) {
    const element = [
        ...document.querySelectorAll<HTMLElement>("[role=option]"),
    ].find((item) => item.textContent === label);
    if (!element) throw new Error(`Account choice missing: ${label}`);

    return element;
}
function selectedId() {
    const form = container.querySelector("form");
    if (!form) throw new Error("Account form missing");

    return new FormData(form).get("accountId");
}

it("shows shared logos in choices and the selected nickname while submitting only the ID", async () => {
    await act(async () => root.render(<AccountForm />));
    expect(trigger().querySelector("img")?.getAttribute("src")).toContain(
        "/_core/logos?domain=anz.com.au",
    );
    expect(selectedId()).toBe("everyday");
    await act(async () => trigger().click());
    expect(
        option("Holiday savings (AUD)")
            .querySelector("img")
            ?.getAttribute("src"),
    ).toContain("/_core/logos?domain=bankwest.com.au");
    expect(option("Not assigned").querySelector("img, svg")).toBeNull();
    expect(option("Unavailable account").getAttribute("aria-disabled")).toBe(
        "true",
    );
    await act(async () => option("Holiday savings (AUD)").click());
    expect(selectedId()).toBe("saver");
    expect(trigger().textContent).toContain("Holiday savings (AUD)");
    expect(trigger().querySelector("img")?.getAttribute("src")).toContain(
        "/_core/logos?domain=bankwest.com.au",
    );
    await act(async () => trigger().click());
    await act(async () => option("Not assigned").click());
    expect(selectedId()).toBe("");
    expect(trigger().querySelector("img")).toBeNull();
});

it("keeps a missing current account visible with the shared bank fallback", async () => {
    await act(async () =>
        root.render(
            <AccountSelectField
                label="Bank account"
                accounts={[]}
                defaultValue="old"
                items={[{ value: "old", label: "Current linked account" }]}
            />,
        ),
    );
    expect(trigger().textContent).toContain("Current linked account");
    expect(trigger().querySelector("img")).toBeNull();
    expect(trigger().querySelector("svg[aria-hidden=true]")).not.toBeNull();
});

it("keeps groups, separators, and other children around account options", async () => {
    await act(async () =>
        root.render(
            <form>
                <AccountSelectField
                    label="Bank account"
                    name="accountId"
                    accounts={accounts}
                    defaultValue=""
                >
                    <SelectGroup>
                        <option value="">Not assigned</option>
                    </SelectGroup>
                    <SelectSeparator />
                    <p>Linked accounts</p>
                    <option value="everyday">Everyday (AUD)</option>
                    <option value="saver">Holiday savings (AUD)</option>
                </AccountSelectField>
            </form>,
        ),
    );
    await act(async () => trigger().click());
    const group = document.querySelector("[data-slot=select-group]");
    expect(group?.textContent).toContain("Not assigned");
    expect(group?.textContent).not.toContain("Everyday");
    expect(
        document.querySelector("[data-slot=select-separator]"),
    ).not.toBeNull();
    expect(
        document.querySelector("[data-slot=select-content]")?.textContent,
    ).toContain("Linked accounts");
    expect(
        option("Everyday (AUD)").querySelector("img")?.getAttribute("src"),
    ).toContain("/_core/logos?domain=anz.com.au");
    await act(async () => option("Holiday savings (AUD)").click());
    expect(selectedId()).toBe("saver");
});

it("supports keyboard typeahead for rich account options", async () => {
    await act(async () => root.render(<AccountForm />));
    await act(async () => trigger().click());
    await act(async () =>
        document.activeElement?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "h", bubbles: true }),
        ),
    );
    await act(async () =>
        document.activeElement?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        ),
    );
    expect(selectedId()).toBe("saver");
    expect(trigger().querySelector("img")?.getAttribute("src")).toContain(
        "/_core/logos?domain=bankwest.com.au",
    );
});
