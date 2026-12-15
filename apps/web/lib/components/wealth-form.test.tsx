import { act, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { z } from "zod";
import { AssetCard } from "../../app/components/wealth/assets/asset-card";
import { AssetLoanSelector } from "../../app/components/wealth/assets/asset-loan-links";
import { formSnapshot } from "../../app/components/wealth/forms/discard-feedback";
import { EntryDialog } from "../../app/components/wealth/forms/entry-dialog";
import { Field } from "../../app/components/wealth/forms/field";
import {
    MoneyField,
    NumberField,
} from "../../app/components/wealth/forms/number-field";
import { OptionalFields } from "../../app/components/wealth/forms/optional-fields";
import {
    ListSelectField,
    SelectField,
} from "../../app/components/wealth/forms/select-field";
import { ValidatedForm } from "../../app/components/wealth/forms/validated-form";
import { fieldNumber } from "../../app/components/wealth/forms/values";
import { PlanningNumber } from "../../app/components/wealth/planning/fields/number";
import type { Liability } from "../wealth/types";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test-client-id",
        instanceName: "Stash",
    }),
}));

let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

function element<T extends HTMLElement>(selector: string): T {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing ${selector}`);

    return node;
}

it.each(["page", "dialog"] as const)(
    "submitting an independent form in a portal leaves the surrounding %s draft alone",
    async (surface) => {
        const saveOuter = vi.fn().mockResolvedValue(undefined);
        const saveInner = vi.fn();
        const inner = createPortal(
            <ValidatedForm id="inner-form" onSubmit={saveInner}>
                <input name="name" defaultValue="inner" />
            </ValidatedForm>,
            document.body,
        );
        await act(async () => {
            root.render(
                surface === "page" ? (
                    <ValidatedForm onSubmit={saveOuter}>{inner}</ValidatedForm>
                ) : (
                    <EntryDialog
                        initiallyOpen
                        title="Outer draft"
                        onSubmit={saveOuter}
                    >
                        {inner}
                    </EntryDialog>
                ),
            );
        });
        const event = new Event("submit", { bubbles: true, cancelable: true });
        await act(async () => {
            element<HTMLFormElement>("#inner-form").dispatchEvent(event);
        });
        expect(event.defaultPrevented).toBe(true);
        expect(saveInner).toHaveBeenCalledOnce();
        expect(saveInner.mock.calls[0]?.[0].get("name")).toBe("inner");
        expect(saveOuter).not.toHaveBeenCalled();
    },
);

const ControlledDialog = () => {
    const [dirty, setDirty] = useState(false);

    return (
        <EntryDialog
            title="Edit budget item"
            initiallyOpen
            dirty={dirty}
            trackFormChanges={false}
            onSubmit={vi.fn()}
        >
            <Field name="name" label="Name" onInput={() => setDirty(true)} />
        </EntryDialog>
    );
};

const Scenario = ({ onChange }: { onChange: (value: number) => void }) => {
    const [value, setValue] = useState(100000);

    return (
        <PlanningNumber
            label="Balance (AUD)"
            value={value}
            onValueChange={(next) => {
                onChange(next);
                setValue(next);
            }}
        />
    );
};

const Amount = ({ value }: { value: string }) => {
    return (
        <fieldset disabled={value !== ""}>
            <MoneyField
                name="startBalance"
                label="Original amount borrowed"
                value={value}
                onChange={() => undefined}
            />
        </fieldset>
    );
};

describe("guided wealth forms", () => {
    it("opens from a trigger and renews the request ID after edits on plain HTTP", async ({
        onTestFinished,
    }) => {
        // Plain HTTP exposes random bytes but omits the secure-context UUID method
        const originalCrypto = globalThis.crypto;
        vi.stubGlobal("crypto", {
            getRandomValues:
                originalCrypto.getRandomValues.bind(originalCrypto),
        });
        onTestFinished(() => {
            vi.stubGlobal("crypto", originalCrypto);
        });

        const save = vi.fn().mockRejectedValueOnce(new Error("Try again"));
        await act(async () =>
            root.render(
                <EntryDialog title="Add account" onSubmit={save}>
                    <input name="name" defaultValue="Cash" />
                </EntryDialog>,
            ),
        );

        // Exercise the same open handler as a click in the running application
        await act(async () => element('[data-slot="dialog-trigger"]').click());
        const form = element<HTMLFormElement>('[role="dialog"] form');
        await act(async () => form.requestSubmit());
        const firstId = z.uuidv4().parse(save.mock.calls[0][1]);

        // A changed payload needs a fresh key even when the first save failed
        element<HTMLInputElement>('input[name="name"]').value = "Savings";
        await act(async () => form.requestSubmit());
        const secondId = z.uuidv4().parse(save.mock.calls[1][1]);
        expect(secondId).not.toBe(firstId);
    });

    it("clears an invalid date error as soon as the completed date is valid", async () => {
        const save = vi.fn();
        await act(async () =>
            root.render(
                <EntryDialog title="Edit date" initiallyOpen onSubmit={save}>
                    <Field name="date" label="Date" type="date" required />
                </EntryDialog>,
            ),
        );
        const input = element<HTMLInputElement>(
            'input[placeholder="DD/MM/YYYY"]',
        );
        await act(async () => {
            input.value = "12/";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () =>
            element<HTMLFormElement>("form").dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(save).not.toHaveBeenCalled();
        await act(async () => {
            input.value = "20/10/2026";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(input.getAttribute("aria-invalid")).toBeNull();
    });

    it("shows a saving promise and protects the dialog until the save finishes", async () => {
        let finish!: () => void;
        const save = vi.fn(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                }),
        );
        const promiseToast = vi.spyOn(toast, "promise");
        await act(async () =>
            root.render(
                <EntryDialog
                    title="Save record"
                    initiallyOpen
                    onSubmit={save}
                    successMessage="Record saved"
                >
                    <Field
                        name="name"
                        label="Name"
                        required
                        defaultValue="Internet"
                    />
                </EntryDialog>,
            ),
        );
        await act(async () =>
            element<HTMLFormElement>("form").dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(element<HTMLFormElement>("form").getAttribute("aria-busy")).toBe(
            "true",
        );
        expect(promiseToast).toHaveBeenCalledWith(
            expect.any(Promise),
            expect.objectContaining({ loading: "Saving…" }),
        );
        expect(
            [...document.querySelectorAll<HTMLButtonElement>("button")].find(
                (button) => button.textContent === "Cancel",
            )?.disabled,
        ).toBe(true);
        await act(async () =>
            element<HTMLButtonElement>('[data-slot="dialog-close"]').click(),
        );
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        const unload = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(unload);
        expect(unload.defaultPrevented).toBe(true);
        await act(async () => finish());
        expect(document.querySelector('[role="dialog"][data-open]')).toBeNull();
        expect(save).toHaveBeenCalledTimes(1);
    });

    it("validates required controls immediately and excludes disabled fieldsets", async () => {
        const save = vi.fn();
        await act(async () =>
            root.render(
                <EntryDialog
                    title="Required fields"
                    initiallyOpen
                    onSubmit={save}
                >
                    <Field name="name" label="Name" required />
                    <fieldset disabled>
                        <Field
                            name="inactive"
                            label="Inactive setting"
                            required
                        />
                    </fieldset>
                </EntryDialog>,
            ),
        );
        const form = element<HTMLFormElement>("form");
        await act(async () =>
            form.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(save).not.toHaveBeenCalled();
        expect(
            element<HTMLInputElement>('input[name="name"]').getAttribute(
                "aria-invalid",
            ),
        ).toBe("true");
        expect(
            element<HTMLInputElement>('input[name="inactive"]').getAttribute(
                "aria-invalid",
            ),
        ).toBeNull();
        await act(async () => {
            const name = element<HTMLInputElement>('input[name="name"]');
            name.value = "Internet";
            name.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(
            element<HTMLInputElement>('input[name="name"]').getAttribute(
                "aria-invalid",
            ),
        ).toBeNull();
        await act(async () =>
            form.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(save).toHaveBeenCalledTimes(1);
    });

    it("opens a linked record directly and keeps one request key for retries", async () => {
        const save = vi.fn().mockRejectedValueOnce(new Error("Try again"));
        const opened = vi.fn();
        const closed = vi.fn();
        await act(async () =>
            root.render(
                <EntryDialog
                    title="Edit linked record"
                    initiallyOpen
                    onOpen={opened}
                    onClose={closed}
                    onSubmit={save}
                >
                    <Field name="name" label="Name" defaultValue="House" />
                </EntryDialog>,
            ),
        );
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        expect(
            document.querySelector('[data-slot="dialog-trigger"]'),
        ).toBeNull();
        expect(opened).toHaveBeenCalledTimes(1);
        const form = element<HTMLFormElement>("form");
        await act(async () =>
            form.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(document.querySelector('[role="alert"]')?.textContent).toBe(
            "Try again",
        );
        expect(save.mock.calls[0][1]).toMatch(/^[a-f0-9-]{36}$/);
        await act(async () =>
            form.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(save.mock.calls[1][1]).toBe(save.mock.calls[0][1]);
        expect(closed).toHaveBeenCalledTimes(1);
    });

    it("keeps the focused field mounted when dialog state updates", async () => {
        await act(async () => root.render(<ControlledDialog />));
        const input = element<HTMLInputElement>('input[name="name"]');
        input.focus();
        await act(async () => {
            input.value = "R";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });

        expect(element<HTMLInputElement>('input[name="name"]')).toBe(input);
        expect(document.activeElement).toBe(input);
    });

    it("clears the dirty navigation guard before closing a linked record", async () => {
        const unload = new Event("beforeunload", { cancelable: true });
        const closed = vi.fn(() => window.dispatchEvent(unload));
        await act(async () =>
            root.render(
                <EntryDialog
                    title="Edit linked record"
                    initiallyOpen
                    onClose={closed}
                    onSubmit={vi.fn()}
                >
                    <Field name="name" label="Name" defaultValue="House" />
                </EntryDialog>,
            ),
        );
        const input = element<HTMLInputElement>('input[name="name"]');
        await act(async () => {
            input.value = "Updated house";
            input.dispatchEvent(new Event("input", { bubbles: true }));
            element<HTMLButtonElement>('[data-slot="dialog-close"]').click();
        });
        expect(closed).not.toHaveBeenCalled();
        expect(document.activeElement?.textContent).toBe("Cancel");
        const cancel = Array.from(
            document.querySelectorAll<HTMLButtonElement>(
                '[role="dialog"] button',
            ),
        ).find((button) => button.textContent === "Cancel");
        vi.mocked(window.confirm).mockReturnValueOnce(true);
        await act(async () => cancel?.click());
        expect(closed).toHaveBeenCalledTimes(1);
        expect(unload.defaultPrevented).toBe(false);
    });

    it("detects partial unnamed date input but ignores the order of unchanged checkbox selections", () => {
        const form = document.createElement("form");
        form.innerHTML =
            '<input id="date" value=""><input type="hidden" name="date" value=""><input type="checkbox" name="loans" value="one" checked><input type="checkbox" name="loans" value="two" checked>';
        const before = formSnapshot(form);
        const checkbox = form.querySelector('input[value="one"]');
        const date = form.querySelector<HTMLInputElement>("#date");
        if (!checkbox || !date) throw new Error("Missing fixture controls");
        form.append(checkbox);
        expect(formSnapshot(form)).toBe(before);
        date.id = "remounted-date";
        expect(formSnapshot(form)).toBe(before);
        date.value = "12/";
        expect(formSnapshot(form)).not.toBe(before);
    });

    it("detects a replacement file with the same name, size, and modified time", () => {
        const form = document.createElement("form");
        let selected = new File(["ab"], "receipt.txt", { lastModified: 1 });
        const NativeFormData = globalThis.FormData;
        vi.stubGlobal(
            "FormData",
            class extends NativeFormData {
                constructor(element?: HTMLFormElement) {
                    super(element);
                    this.append("receipt", selected);
                }
            },
        );

        try {
            const baseline = formSnapshot(form);
            expect(formSnapshot(form)).toBe(baseline);
            selected = new File(["cd"], "receipt.txt", { lastModified: 1 });
            expect(formSnapshot(form)).not.toBe(baseline);
        } finally {
            vi.unstubAllGlobals();
        }
    });
    it.each(["none", "name", "budget"])(
        "loads optional defaults without inventing edits and preserves existing dirty state (%s)",
        async (edited) => {
            const renderForm = (loaded: boolean) =>
                root.render(
                    <EntryDialog
                        title="Vehicle budgets"
                        initiallyOpen
                        onSubmit={vi.fn()}
                    >
                        <Field name="name" label="Name" defaultValue="Car" />
                        <OptionalFields title="Running-cost budgets">
                            {loaded && (
                                <SelectField
                                    name="registrationBudgetId"
                                    label="Registration budget"
                                    defaultValue="registration"
                                >
                                    <option value="">No linked budget</option>
                                    <option value="registration">
                                        Registration
                                    </option>
                                </SelectField>
                            )}
                        </OptionalFields>
                    </EntryDialog>,
                );
            await act(async () => renderForm(false));
            if (edited === "name") {
                await act(async () => {
                    const input =
                        element<HTMLInputElement>('input[name="name"]');
                    input.value = "Updated car";
                    input.dispatchEvent(new Event("input", { bubbles: true }));
                });
            }
            await act(async () => renderForm(true));
            await act(async () =>
                element<HTMLButtonElement>(
                    '[data-slot="collapsible-trigger"]',
                ).click(),
            );
            const selectBudget = async (label: string) => {
                await act(async () =>
                    element<HTMLButtonElement>('[role="combobox"]').click(),
                );
                const option = [
                    ...document.querySelectorAll<HTMLElement>(
                        '[role="option"]',
                    ),
                ].find((node) => node.textContent === label);
                expect(option).toBeDefined();
                await act(async () => option?.click());
            };
            if (edited === "budget") await selectBudget("No linked budget");
            await act(async () =>
                element<HTMLButtonElement>(
                    '[data-slot="dialog-close"]',
                ).click(),
            );
            expect(window.confirm).toHaveBeenCalledTimes(
                edited !== "none" ? 1 : 0,
            );
            expect(
                Boolean(document.querySelector('[role="dialog"][data-open]')),
            ).toBe(edited !== "none");
            if (edited !== "none") {
                if (edited === "budget") await selectBudget("Registration");
                await act(async () => {
                    const input =
                        element<HTMLInputElement>('input[name="name"]');
                    input.value = "Car";
                    input.dispatchEvent(new Event("input", { bubbles: true }));
                    element<HTMLButtonElement>(
                        '[data-slot="dialog-close"]',
                    ).click();
                });
                expect(window.confirm).toHaveBeenCalledTimes(1);
                expect(
                    document.querySelector('[role="dialog"][data-open]'),
                ).toBeNull();
            }
        },
    );
    it.each([false, true])(
        "compares named controls across removal and remount without losing edits (%s)",
        async (edited) => {
            const renderForm = (
                generation: number,
                show: boolean,
                value: string,
            ) =>
                root.render(
                    <EntryDialog
                        title="Remounted fields"
                        initiallyOpen
                        onSubmit={vi.fn()}
                    >
                        {show && (
                            <SelectField
                                key={generation}
                                name="currency"
                                label="Currency"
                                defaultValue={value}
                            >
                                <option value="AUD">Australian dollars</option>
                                <option value="USD">US dollars</option>
                            </SelectField>
                        )}
                    </EntryDialog>,
                );
            await act(async () => renderForm(0, true, "AUD"));
            await act(async () => renderForm(0, false, "AUD"));
            await act(async () => renderForm(1, true, edited ? "USD" : "AUD"));
            await act(async () =>
                element<HTMLButtonElement>(
                    '[data-slot="dialog-close"]',
                ).click(),
            );
            expect(window.confirm).toHaveBeenCalledTimes(edited ? 1 : 0);
            if (edited) {
                await act(async () => renderForm(2, true, "AUD"));
                await act(async () =>
                    element<HTMLButtonElement>(
                        '[data-slot="dialog-close"]',
                    ).click(),
                );
                expect(window.confirm).toHaveBeenCalledTimes(1);
            }
            expect(
                document.querySelector('[role="dialog"][data-open]'),
            ).toBeNull();
        },
    );
    it("confirms changed fields and permits dismissal after reverting", async () => {
        await act(async () =>
            root.render(
                <EntryDialog title="Edit bill" onSubmit={vi.fn()}>
                    <Field name="name" label="Name" defaultValue="Internet" />
                </EntryDialog>,
            ),
        );
        await act(async () =>
            element<HTMLButtonElement>('[data-slot="dialog-trigger"]').click(),
        );
        const input = element<HTMLInputElement>('input[name="name"]');
        await act(async () => {
            input.value = "Mobile";
            input.dispatchEvent(new Event("input", { bubbles: true }));
            element<HTMLButtonElement>('[data-slot="dialog-close"]').click();
        });
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        expect(document.activeElement?.textContent).toBe("Cancel");
        await act(async () => {
            input.value = "Internet";
            input.dispatchEvent(new Event("input", { bubbles: true }));
            element<HTMLButtonElement>('[data-slot="dialog-close"]').click();
        });
        expect(document.querySelector('[role="dialog"][data-open]')).toBeNull();
    });

    it("allows Cancel to discard a dirty form after confirmation", async () => {
        await act(async () =>
            root.render(
                <EntryDialog title="Edit bill" onSubmit={vi.fn()}>
                    <Field name="name" label="Name" defaultValue="Internet" />
                </EntryDialog>,
            ),
        );
        await act(async () =>
            element<HTMLButtonElement>('[data-slot="dialog-trigger"]').click(),
        );
        const input = element<HTMLInputElement>('input[name="name"]');
        await act(async () => {
            input.value = "Mobile";
            input.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "Escape",
                    bubbles: true,
                    cancelable: true,
                }),
            );
        });
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        const cancel = Array.from(
            document.querySelectorAll<HTMLButtonElement>(
                '[role="dialog"] button',
            ),
        ).find((button) => button.textContent === "Cancel");
        vi.mocked(window.confirm).mockReturnValueOnce(true);
        await act(async () => cancel?.click());
        expect(document.querySelector('[role="dialog"][data-open]')).toBeNull();
    });

    it("lets a child interaction consume Escape before dismissing its dialog", async () => {
        const submit = vi.fn();
        const render = (escapeDismissDisabled: boolean) =>
            root.render(
                <EntryDialog
                    title="Edit grouped rule"
                    onSubmit={submit}
                    escapeDismissDisabled={escapeDismissDisabled}
                >
                    <Field name="phrase" label="Phrase" defaultValue="Telco" />
                </EntryDialog>,
            );
        await act(async () => render(true));
        await act(async () =>
            element<HTMLButtonElement>('[data-slot="dialog-trigger"]').click(),
        );
        const childEscape = vi.fn();
        document.addEventListener("keydown", childEscape);
        try {
            await act(async () =>
                element<HTMLInputElement>('input[name="phrase"]').dispatchEvent(
                    new KeyboardEvent("keydown", {
                        key: "Escape",
                        bubbles: true,
                        cancelable: true,
                    }),
                ),
            );
            expect(
                document.querySelector('[role="dialog"][data-open]'),
            ).not.toBeNull();
            expect(childEscape).toHaveBeenCalledTimes(1);
            expect(childEscape.mock.calls[0][0].defaultPrevented).toBe(false);
            await act(async () => render(false));
            await act(async () =>
                element<HTMLInputElement>('input[name="phrase"]').dispatchEvent(
                    new KeyboardEvent("keydown", {
                        key: "Escape",
                        bubbles: true,
                        cancelable: true,
                    }),
                ),
            );
            expect(
                document.querySelector('[role="dialog"][data-open]'),
            ).toBeNull();
            expect(submit).not.toHaveBeenCalled();
        } finally {
            document.removeEventListener("keydown", childEscape);
        }
    });
    it("preserves decimal entry and grouping while updating a numeric scenario", async () => {
        const change = vi.fn();
        await act(async () => root.render(<Scenario onChange={change} />));
        const input = element<HTMLInputElement>('input[type="text"]');
        expect(input.value).toBe("100,000");
        for (const text of ["6", "6.", "6.2", "6.25", "1,000.50", ""]) {
            await act(async () => {
                input.value = text;
                input.dispatchEvent(new Event("input", { bubbles: true }));
            });
            expect(input.value).toBe(text);
            expect(change).toHaveBeenLastCalledWith(
                text === "" ? Number.NaN : Number(text.replaceAll(",", "")),
            );
        }
    });

    it("starts dialog entry at the first field rather than its help button", async () => {
        await act(async () =>
            root.render(
                <EntryDialog title="Record a repayment" onSubmit={vi.fn()}>
                    <MoneyField
                        name="principal"
                        label="Principal paid"
                        help="The amount that reduces the balance."
                    />
                </EntryDialog>,
            ),
        );
        await act(async () =>
            element<HTMLButtonElement>('[data-slot="dialog-trigger"]').click(),
        );
        await vi.waitFor(() =>
            expect(document.activeElement).toBe(
                element<HTMLInputElement>('input[name="principal"]'),
            ),
        );
    });

    it("limits a property to four loan portions and retains unavailable existing links", async () => {
        const loans: Liability[] = Array.from({ length: 5 }, (_, i) => ({
            id: `loan-${i}`,
            name: `Portion ${i + 1}`,
            type: "mortgage",
            currency: "AUD",
            startBalance: 100,
            currentBalance: 90,
            interestRate: 6,
            minimumPayment: 10,
            frequency: "month",
            linkedAccountId: null,
            balanceSource: "manual",
            effectiveBalance: 90,
            bankObservedAt: null,
            bankFreshness: null,
            bankLogo:
                i === 0 ? "https://assets.bank.example.com.au/logo.png" : null,
        }));
        await act(async () =>
            root.render(
                <form>
                    <AssetLoanSelector
                        loans={loans}
                        initialIds={["unavailable"]}
                        limit={4}
                    />
                </form>,
            ),
        );
        expect(
            new FormData(element<HTMLFormElement>("form")).getAll(
                "liabilityIds",
            ),
        ).toEqual(["unavailable"]);
        const logo = container.querySelector("label img");
        const sharedLogo = new URL(
            "/_core/logos?domain=example.com.au",
            window.location.origin,
        ).href;
        expect(logo?.getAttribute("src")).toBe(sharedLogo);
        expect(logo?.closest("label")?.textContent).toContain("Portion 1");
        expect(logo?.getAttribute("alt")).toBe("");
        const choices = Array.from(
            container.querySelectorAll<HTMLElement>('[role="checkbox"]'),
        );
        for (const choice of choices.slice(1, 4))
            await act(async () => choice.click());
        expect(container.textContent).toContain("4 of 4 loans linked");
        expect(choices[4].getAttribute("aria-disabled")).toBe("true");
        expect(
            new FormData(element<HTMLFormElement>("form")).getAll(
                "liabilityIds",
            ),
        ).toEqual(["unavailable", "loan-0", "loan-1", "loan-2"]);
        expect(container.textContent).not.toContain("Combined debt");
        await act(async () => choices[0].click());
        expect(choices[4].getAttribute("aria-disabled")).not.toBe("true");
        expect(container.textContent).toContain("Combined debt $270.00");
        await act(async () =>
            root.render(
                <AssetCard
                    asset={{
                        id: "property",
                        kind: "property",
                        name: "Home",
                        currency: "AUD",
                        currentValue: 200,
                        purchaseValue: 200,
                        valuationDate: null,
                        isPrimaryResidence: true,
                        liabilityIds: [loans[0].id, loans[1].id],
                    }}
                    loans={loans}
                    actions={null}
                />,
            ),
        );
        const cardLogo = container.querySelector("li img");
        expect(cardLogo?.getAttribute("src")).toBe(sharedLogo);
        expect(cardLogo?.closest("li")?.textContent).toContain("Portion 1");
        expect(container.querySelectorAll("li img")).toHaveLength(1);
    });

    it("uses null placeholder values while preserving form and numeric defaults", async () => {
        await act(async () =>
            root.render(
                <form>
                    <SelectField name="loan" label="Loan" defaultValue="">
                        <option value="">No linked loan</option>
                        <option value="fixed">Fixed portion</option>
                    </SelectField>
                    <SelectField
                        name="weekday"
                        label="Week starts"
                        defaultValue={0}
                    >
                        <option value={0}>Monday</option>
                        <option value={6}>Sunday</option>
                    </SelectField>
                </form>,
            ),
        );
        expect(container.querySelector("select")).toBeNull();
        const form = element<HTMLFormElement>("form");
        const triggers = container.querySelectorAll(
            '[data-slot="select-trigger"]',
        );
        expect(new FormData(form).get("loan")).toBe("");
        expect(new FormData(form).get("weekday")).toBe("0");
        expect(triggers[0]?.hasAttribute("data-placeholder")).toBe(true);
        expect(triggers[1]?.hasAttribute("data-placeholder")).toBe(false);
        expect(container.textContent).toContain("No linked loan");
        expect(container.textContent).toContain("Monday");
    });

    it("renders option contents in the menu and the selected value", async () => {
        await act(async () =>
            root.render(
                <form>
                    <SelectField
                        name="loanType"
                        label="Debt type"
                        defaultValue="mortgage"
                    >
                        <option value="mortgage">
                            <svg data-icon="home" />
                            <span>Mortgage</span>
                        </option>
                        <option value="vehicle">
                            <svg data-icon="car" />
                            <span>Vehicle finance</span>
                        </option>
                    </SelectField>
                </form>,
            ),
        );
        const trigger = element<HTMLButtonElement>("[role=combobox]");
        expect(trigger.querySelector("[data-icon=home]")).not.toBeNull();
        expect(trigger.textContent).toContain("Mortgage");
        expect(
            new FormData(element<HTMLFormElement>("form")).get("loanType"),
        ).toBe("mortgage");
        await act(async () => trigger.click());
        const vehicle = [
            ...document.querySelectorAll<HTMLElement>("[role=option]"),
        ].find((item) => item.textContent?.includes("Vehicle finance"));
        expect(vehicle?.querySelector("[data-icon=car]")).not.toBeNull();
        await act(async () => vehicle?.click());
        expect(trigger.querySelector("[data-icon=car]")).not.toBeNull();
        expect(trigger.textContent).toContain("Vehicle finance");
        expect(
            new FormData(element<HTMLFormElement>("form")).get("loanType"),
        ).toBe("vehicle");
    });

    it("shows a typed date and submits ISO dates without a native date control", async () => {
        await act(async () =>
            root.render(
                <form>
                    <Field
                        type="date"
                        name="date"
                        label="Valuation date"
                        required
                        defaultValue="2026-10-09"
                    />
                </form>,
            ),
        );
        expect(container.querySelector('input[type="date"]')).toBeNull();
        const input = element<HTMLInputElement>('input[type="text"]');
        expect(input.value).toBe("09/10/2026");
        const form = element<HTMLFormElement>("form");
        expect(new FormData(form).get("date")).toBe("2026-10-09");
        await act(async () => {
            input.value = "31/02/2026";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(form.checkValidity()).toBe(false);
        expect(new FormData(form).get("date")).toBe("");
        await act(async () => {
            input.value = "28/02/2026";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(form.checkValidity()).toBe(true);
        expect(new FormData(form).get("date")).toBe("2026-02-28");
    });

    it("associates compound amount and schedule labels with separate controls", async () => {
        await act(async () =>
            root.render(
                <form>
                    <MoneyField label="Rent" name="rent" defaultValue={550}>
                        <ListSelectField
                            label="Rent frequency"
                            name="frequency"
                            showLabel={false}
                            defaultValue="week"
                            items={[{ label: "Weekly", value: "week" }]}
                        />
                    </MoneyField>
                </form>,
            ),
        );
        const input = element<HTMLInputElement>('input[name="rent"]');
        expect(
            document.querySelector(`label[for="${input.id}"]`)?.textContent,
        ).toBe("Rent");
        expect(input.required).toBe(true);
        const trigger = element<HTMLButtonElement>(
            '[data-slot="select-trigger"]',
        );
        expect(
            document.querySelector(`label[for="${trigger.id}"]`)?.textContent,
        ).toBe("Rent frequency");
        expect(
            new FormData(element<HTMLFormElement>("form")).get("frequency"),
        ).toBe("week");
    });

    it("rejects a repayment above the balance instead of silently clamping it", async () => {
        await act(async () =>
            root.render(
                <form>
                    <MoneyField
                        label="Principal"
                        name="principal"
                        max={100}
                        defaultValue={120}
                    />
                </form>,
            ),
        );
        const input = element<HTMLInputElement>('input[name="principal"]');
        expect(input.value).toBe("120");
        expect(input.checkValidity()).toBe(false);
        expect(input.validationMessage).toContain("100");
        await act(async () => {
            input.value = "90";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(input.checkValidity()).toBe(true);
    });

    it("keeps an optional numeric field blank, including a zero value when supplied", async () => {
        await act(async () =>
            root.render(
                <form>
                    <NumberField
                        label="Super"
                        name="super"
                        min={0}
                        max={100}
                        suffix="%"
                        defaultValue=""
                    />
                    <MoneyField
                        label="Bonus"
                        name="bonus"
                        required={false}
                        defaultValue={0}
                    />
                </form>,
            ),
        );
        expect(element<HTMLInputElement>('input[name="super"]').value).toBe("");
        expect(element<HTMLFormElement>("form").checkValidity()).toBe(true);
        expect(
            fieldNumber(
                new FormData(element<HTMLFormElement>("form")),
                "bonus",
            ),
        ).toBe(0);
    });

    it("formats a controlled amount when a linked value arrives after mount", async () => {
        await act(async () => root.render(<Amount value="" />));
        const input = element<HTMLInputElement>('input[name="startBalance"]');
        expect(input.value).toBe("");
        await act(async () => root.render(<Amount value="201660.98" />));
        expect(input.value).toBe("201,660.98");
        expect(input.matches(":disabled")).toBe(true);
    });

    it("formats initial money and parses the displayed value on submit", async () => {
        await act(async () =>
            root.render(
                <form>
                    <MoneyField
                        name="amount"
                        label="Amount"
                        defaultValue={123456.78}
                    />
                </form>,
            ),
        );
        const form = element<HTMLFormElement>("form");
        const input = element<HTMLInputElement>('input[name="amount"]');
        expect(input.value).toBe("123,456.78");

        input.value = "98,765.43";
        const data = new FormData(form);
        expect(data.get("amount")).toBe("98,765.43");
        expect(fieldNumber(data, "amount")).toBe(98765.43);
    });

    it("keeps collapsed optional values in the submitted form", async () => {
        await act(async () =>
            root.render(
                <form>
                    <OptionalFields
                        title="Additional details"
                        description="Optional employer details"
                    >
                        <Field
                            name="domain"
                            label="Employer domain"
                            defaultValue="example.com.au"
                        />
                    </OptionalFields>
                </form>,
            ),
        );
        const trigger = element<HTMLButtonElement>(
            '[data-slot="collapsible-trigger"]',
        );
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(
            new FormData(element<HTMLFormElement>("form")).get("domain"),
        ).toBe("example.com.au");
        await act(async () =>
            element<HTMLElement>('[data-slot="collapsible-trigger"]').click(),
        );
        const input = element<HTMLInputElement>('input[name="domain"]');
        input.value = "updated.example.com.au";
        await act(async () =>
            element<HTMLElement>('[data-slot="collapsible-trigger"]').click(),
        );
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(
            new FormData(element<HTMLFormElement>("form")).get("domain"),
        ).toBe("updated.example.com.au");
    });

    it("reveals an invalid optional control without sending a save", async () => {
        const save = vi.fn();
        await act(async () =>
            root.render(
                <EntryDialog
                    title="Add employment"
                    description="Configure your employer"
                    onSubmit={save}
                >
                    <OptionalFields
                        title="Additional details"
                        description="Optional pay details"
                    >
                        <Field
                            name="super"
                            label="Employer super"
                            type="number"
                            max={100}
                            defaultValue={101}
                        />
                    </OptionalFields>
                </EntryDialog>,
            ),
        );
        await act(async () =>
            element<HTMLButtonElement>('[data-slot="dialog-trigger"]').click(),
        );
        expect(
            element<HTMLButtonElement>(
                '[data-slot="collapsible-trigger"]',
            ).getAttribute("aria-expanded"),
        ).toBe("false");
        await act(async () => {
            expect(element<HTMLFormElement>("form").checkValidity()).toBe(
                false,
            );
            expect(
                element<HTMLButtonElement>(
                    '[data-slot="collapsible-trigger"]',
                ).getAttribute("aria-expanded"),
            ).toBe("true");
        });
        expect(save).not.toHaveBeenCalled();
    });
});
