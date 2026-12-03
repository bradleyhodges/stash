import type { SelectRootProps } from "@repo/design-system/components/select";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import {
    ListSelectField,
    TimezoneSelectField,
} from "../../app/components/wealth/forms/select-field";

type ChangeHandler = NonNullable<
    SelectRootProps<string | null>["onValueChange"]
>;
const observed = vi.hoisted(() => ({
    handlers: new Map<string, ChangeHandler>(),
}));
vi.mock("@repo/design-system/components/select", async (importOriginal) => {
    const actual =
        await importOriginal<
            typeof import("@repo/design-system/components/select")
        >();

    return {
        ...actual,
        Select: (props: SelectRootProps<string | null>) => {
            if (props.name && props.onValueChange)
                observed.handlers.set(props.name, props.onValueChange);

            return <actual.Select {...props} />;
        },
    };
});

let root: Root;
let container: HTMLDivElement;
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
    observed.handlers.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

function ChoiceForm({
    name,
    choices,
    onChange,
}: {
    name: string;
    choices: { label: string; value: string | null }[];
    onChange: ChangeHandler;
}) {
    const [value, setValue] = useState(choices[0]?.value ?? null);

    return (
        <form>
            <ListSelectField
                name={name}
                label={name}
                value={value}
                items={choices.map((choice) => ({ ...choice }))}
                onValueChange={(next, details) => {
                    onChange(next, details);
                    setValue(next);
                }}
            />
        </form>
    );
}

async function choose(label: string) {
    const trigger =
        container.querySelector<HTMLButtonElement>('[role="combobox"]');
    if (!trigger) throw new Error("Missing selector");
    await act(async () => trigger.click());
    const option = [
        ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((item) => item.textContent?.trim() === label);
    if (!option) throw new Error(`Missing ${label} option`);
    await act(async () => {
        option.dispatchEvent(
            Object.assign(new MouseEvent("pointerdown", { bubbles: true }), {
                pointerType: "mouse",
            }),
        );
        option.click();
    });
}

function selected(name: string) {
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing form");

    return new FormData(form).get(name);
}

it.each([
    { name: "category", values: ["Uncategorised", "Hobbies"] },
    { name: "frequency", values: ["month", "two-months"] },
    { name: "priority", values: ["flexible", "essential"] },
] as const)(
    "preserves a selected $name after the library emits a synthetic null",
    async ({ name, values }) => {
        const changed = vi.fn<ChangeHandler>();
        await act(async () =>
            root.render(
                <ChoiceForm
                    name={name}
                    choices={values.map((value) => ({ value, label: value }))}
                    onChange={changed}
                />,
            ),
        );
        await choose(values[1]);
        expect(selected(name)).toBe(values[1]);
        changed.mockClear();
        const details: Parameters<ChangeHandler>[1] = {
            reason: "none",
            event: new Event("base-ui"),
            cancel: vi.fn(),
            allowPropagation: vi.fn(),
            isCanceled: false,
            isPropagationAllowed: false,
            trigger: undefined,
        };
        const callback = observed.handlers.get(name);
        if (!callback) throw new Error("Missing selector callback");
        await act(async () => callback(null, details));
        expect(details.cancel).toHaveBeenCalledOnce();
        expect(changed).not.toHaveBeenCalled();
        expect(selected(name)).toBe(values[1]);
        expect(
            container.querySelector('[role="combobox"]')?.textContent,
        ).toContain(values[1]);
    },
);

it("includes a named timezone in native form data and omits disabled fields", async () => {
    const form = (disabled = false) => (
        <form>
            <TimezoneSelectField
                name="timezone"
                label="Time zone"
                defaultValue="Australia/Perth"
                disabled={disabled}
            />
        </form>
    );
    await act(async () => root.render(form()));
    expect(selected("timezone")).toBe("Australia/Perth");
    await act(async () => root.render(form(true)));
    expect(selected("timezone")).toBeNull();
});

it("reuses zone formatters and refreshes seasonal offsets when reopened", async () => {
    // jsdom omits the scrolling API used to reveal the highlighted command.
    const scroll = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        "scrollIntoView",
    );
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        value: vi.fn(),
    });
    const supported = vi
        .spyOn(Intl, "supportedValuesOf")
        .mockReturnValue(["Australia/Lord_Howe"]);
    const format = vi.spyOn(Intl, "DateTimeFormat");
    try {
        vi.setSystemTime(new Date("2026-01-15T10:00:00Z"));
        await act(async () =>
            root.render(<TimezoneSelectField label="Time zone" value="UTC" />),
        );
        const trigger =
            container.querySelector<HTMLButtonElement>('[role="combobox"]');
        if (!trigger) throw new Error("Missing time zone picker");
        const constructions = () =>
            format.mock.calls.filter(
                ([, options]) => options?.timeZoneName === "shortOffset",
            ).length;

        expect(constructions()).toBe(0);
        await act(async () => trigger.click());
        expect(document.body.textContent).toContain(
            "GMT+11Australia/Lord Howe",
        );
        expect(constructions()).toBe(2);

        await act(async () => trigger.click());
        vi.setSystemTime(new Date("2026-07-15T10:00:00Z"));
        await act(async () => trigger.click());
        expect(document.body.textContent).toContain(
            "GMT+10:30Australia/Lord Howe",
        );
        expect(constructions()).toBe(2);
    } finally {
        if (scroll)
            Object.defineProperty(
                HTMLElement.prototype,
                "scrollIntoView",
                scroll,
            );
        else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
        supported.mockRestore();
        format.mockRestore();
        vi.useRealTimers();
    }
});

it("allows choosing and clearing an optional account", async () => {
    const changed = vi.fn<ChangeHandler>();
    await act(async () =>
        root.render(
            <ChoiceForm
                name="accountId"
                choices={[
                    { value: null, label: "Not assigned" },
                    { value: "everyday", label: "Everyday" },
                ]}
                onChange={changed}
            />,
        ),
    );
    expect(selected("accountId")).toBe("");
    await choose("Everyday");
    expect(selected("accountId")).toBe("everyday");
    await choose("Not assigned");
    expect(selected("accountId")).toBe("");
    expect(changed).toHaveBeenLastCalledWith(
        null,
        expect.objectContaining({ reason: "item-press", isCanceled: false }),
    );
    await choose("Everyday");
    expect(selected("accountId")).toBe("everyday");
});
