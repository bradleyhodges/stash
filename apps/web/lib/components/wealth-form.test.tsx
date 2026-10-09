import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import {
    EntryDialog,
    Field,
    fieldNumber,
    MoneyField,
    OptionalFields,
} from "../../app/components/wealth/form";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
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
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

function element<T extends HTMLElement>(selector: string): T {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing ${selector}`);
    return node;
}

describe("guided wealth forms", () => {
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
        const details = element<HTMLDetailsElement>("details");
        expect(details.open).toBe(false);
        expect(
            new FormData(element<HTMLFormElement>("form")).get("domain"),
        ).toBe("example.com.au");
        await act(async () => element<HTMLElement>("summary").click());
        const input = element<HTMLInputElement>('input[name="domain"]');
        input.value = "updated.example.com.au";
        await act(async () => element<HTMLElement>("summary").click());
        expect(details.open).toBe(false);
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
        expect(element<HTMLDetailsElement>("details").open).toBe(false);
        await act(async () => {
            expect(element<HTMLFormElement>("form").checkValidity()).toBe(
                false,
            );
        });
        expect(element<HTMLDetailsElement>("details").open).toBe(true);
        expect(save).not.toHaveBeenCalled();
    });
});
