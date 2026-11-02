import { CommandItem } from "@repo/design-system/components/command";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FormProvider, useForm } from "react-hook-form";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UserStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/user";
import { SearchableSelectField } from "@/app/components/setup/form-fields/select";
import type { FormSchema } from "@/app/schemas/setup/form";

let root: Root | undefined;
let container: HTMLDivElement;
const scrollDescriptor = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "scrollIntoView",
);

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        value: vi.fn(),
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root?.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (scrollDescriptor)
        Object.defineProperty(
            HTMLElement.prototype,
            "scrollIntoView",
            scrollDescriptor,
        );
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

/** Exercise the real menu and form controller rather than a mocked selection callback. */
const TimezoneForm = ({ custom = false }: { custom?: boolean }) => {
    const form = useForm<FormSchema>({
        defaultValues: { timezone: "Australia/Perth" },
    });

    return (
        <FormProvider {...form}>
            <SearchableSelectField
                name="timezone"
                label="Timezone"
                control={form.control}
                clearErrors={form.clearErrors}
                items={[
                    { value: "Australia/Perth", label: "Australia/Perth" },
                    { value: "Pacific/Auckland", label: "Pacific/Auckland" },
                ]}
            >
                {custom
                    ? (select) => (
                          <>
                              <CommandItem
                                  value="Australia/Perth"
                                  onSelect={select}
                              >
                                  Australia/Perth
                              </CommandItem>
                              <CommandItem
                                  value="Pacific/Auckland"
                                  onSelect={select}
                              >
                                  Pacific/Auckland
                              </CommandItem>
                          </>
                      )
                    : undefined}
            </SearchableSelectField>
            <output aria-label="Saved timezone">
                {form.watch("timezone")}
            </output>
        </FormProvider>
    );
};

it.each([false, true])(
    "commits a clicked timezone and closes the setup menu (custom choices: %s)",
    async (custom) => {
        await act(async () => root?.render(<TimezoneForm custom={custom} />));
        const trigger = container.querySelector<HTMLButtonElement>(
            'button[role="combobox"]',
        );
        expect(trigger).toBeTruthy();
        await act(async () => {
            trigger?.dispatchEvent(
                Object.assign(
                    new MouseEvent("pointerdown", { bubbles: true }),
                    { pointerType: "mouse" },
                ),
            );
            trigger?.dispatchEvent(
                new MouseEvent("mousedown", { bubbles: true, button: 0 }),
            );
            trigger?.click();
        });
        expect(trigger?.getAttribute("aria-expanded")).toBe("true");
        const option = [
            ...document.querySelectorAll<HTMLElement>('[role="option"]'),
        ].find((element) => element.textContent === "Pacific/Auckland");
        expect(option).toBeTruthy();
        await act(async () => option?.click());
        expect(container.querySelector("output")?.textContent).toBe(
            "Pacific/Auckland",
        );
        expect(trigger?.getAttribute("aria-expanded")).toBe("false");
    },
);

it("commits a timezone through keyboard selection without saving a highlighted option early", async () => {
    await act(async () => root?.render(<TimezoneForm custom />));
    const trigger = container.querySelector<HTMLButtonElement>(
        'button[role="combobox"]',
    );
    await act(async () => {
        trigger?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
        trigger?.click();
    });
    const search = document.querySelector<HTMLInputElement>("[cmdk-input]");
    expect(search).toBeTruthy();
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(search, "Auckland");
        search?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.querySelector("output")?.textContent).toBe(
        "Australia/Perth",
    );
    await act(async () =>
        search?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        ),
    );
    expect(container.querySelector("output")?.textContent).toBe(
        "Pacific/Auckland",
    );
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");
});

/** Keep ordinary browser input events connected to the first administrator's form values. */
const AdministratorForm = () => {
    const form = useForm<FormSchema>({
        defaultValues: {
            name: "",
            username: "",
            email: "",
            password: "",
            confirmPassword: "",
        },
    });

    return (
        <FormProvider {...form}>
            <UserStep />
            <output>{JSON.stringify(form.watch())}</output>
        </FormProvider>
    );
};

it("retains typed administrator fields and password spaces in the rendered setup form", async () => {
    await act(async () => root?.render(<AdministratorForm />));
    const fields = {
        name: "Example",
        username: "New.Admin",
        email: "fixture@example.invalid",
        password: "  twelve characters  ",
        confirmPassword: "  twelve characters  ",
    };
    for (const [name, value] of Object.entries(fields)) {
        const input = container.querySelector<HTMLInputElement>(
            `input[name="${name}"]`,
        );
        expect(input).toBeTruthy();
        await act(async () => {
            Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value",
            )?.set?.call(input, value);
            input?.dispatchEvent(new Event("input", { bubbles: true }));
        });
    }
    expect(
        JSON.parse(container.querySelector("output")?.textContent ?? "{}"),
    ).toEqual(fields);
});
