import { CommandItem } from "@repo/design-system/components/command";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FormProvider, useForm } from "react-hook-form";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FinancialAdviceStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/financial-advice";
import { UserStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/user";
import { SearchableSelectField } from "@/app/components/setup/form-fields/select";
import type { FormSchema } from "@/app/schemas/setup/form";
import { useSetupStore } from "@/app/state/setup";

// Next supplies dimensions for static image imports during its build.
vi.mock("@/app/assets/img/reallybruh.png", () => ({
    default: { src: "/terms.png", width: 100, height: 100 },
}));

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

/** Mount the read gate with the same form controller used by the setup wizard. */
const TermsForm = () => {
    const form = useForm<FormSchema>({
        defaultValues: { acceptFinancialAdvice: false },
    });

    return (
        <FormProvider {...form}>
            <FinancialAdviceStep />
        </FormProvider>
    );
};

it("only unlocks acceptance when the end of the terms is visible and leaves consent unchecked", async () => {
    vi.stubGlobal("matchMedia", () => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }));
    let updateVisibility: ((ratio: number) => void) | undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
        "IntersectionObserver",
        class {
            constructor(
                callback: (
                    entries: {
                        isIntersecting: boolean;
                        intersectionRatio: number;
                    }[],
                ) => void,
            ) {
                updateVisibility = (ratio) =>
                    callback([
                        { isIntersecting: ratio > 0, intersectionRatio: ratio },
                    ]);
            }
            observe() {}
            disconnect = disconnect;
        },
    );
    useSetupStore.setState({
        hasReadFinancialAdvice: false,
        validationAttempt: 1,
    });
    try {
        await act(async () => root?.render(<TermsForm />));
        const checkbox = container.querySelector<HTMLInputElement>(
            'input[type="checkbox"]',
        );
        expect(checkbox?.disabled).toBe(true);
        expect(container.textContent).toContain(
            "Read all terms before accepting",
        );
        await act(async () => updateVisibility?.(0.5));
        expect(checkbox?.disabled).toBe(true);
        await act(async () => updateVisibility?.(1));
        expect(checkbox?.disabled).toBe(false);
        expect(checkbox?.checked).toBe(false);
        expect(container.textContent).not.toContain(
            "Read all terms before accepting",
        );
        expect(disconnect).toHaveBeenCalled();
    } finally {
        await act(async () => root?.render(null));
        useSetupStore.setState({
            hasReadFinancialAdvice: false,
            validationAttempt: 0,
        });
    }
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
                searchPlaceholder="Find a timezone"
                renderValue={(_value, label) => `Selected: ${label}`}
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
        expect(trigger?.textContent).toContain("Selected: Australia/Perth");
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
    expect(search?.placeholder).toBe("Find a timezone");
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

it("reveals the targeted password for ten seconds with a single button", async () => {
    vi.useFakeTimers();
    try {
        await act(async () => root?.render(<AdministratorForm />));
        const password = container.querySelector<HTMLInputElement>(
            'input[name="password"]',
        );
        if (!password) throw new Error("Expected the password input");

        const toggle = [...container.querySelectorAll("button")].find(
            (button) => button.getAttribute("aria-controls") === password.id,
        );
        if (!toggle)
            throw new Error("Expected a toggle for the password input");

        expect(toggle.parentElement?.closest("button")).toBeNull();
        await act(async () => toggle.click());

        expect(password.type).toBe("text");
        await act(async () => vi.advanceTimersByTime(9_999));
        expect(password.type).toBe("text");

        await act(async () => vi.advanceTimersByTime(1));
        expect(password.type).toBe("password");
    } finally {
        vi.useRealTimers();
    }
});
