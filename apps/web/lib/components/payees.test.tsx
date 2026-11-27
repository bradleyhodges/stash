import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import { PayeeInput } from "../../app/components/wealth/payees/payee-input";

const mocks = vi.hoisted(() => ({ query: vi.fn(), change: vi.fn() }));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" }, figtree: { className: "" } },
}));
vi.mock("@/lib/wealth/payees", () => ({
    usePayees: mocks.query,
    usePayeeSearch: (value: string) => value,
}));
const payee = {
    id: "payee_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    name: "Acme Water",
    archivedAt: null,
    budgetItemCount: 1,
};
let container: HTMLDivElement;
let root: Root;
function Harness({
    initial = "",
    id = null,
}: {
    initial?: string;
    id?: string | null;
}) {
    const [value, setValue] = useState({ merchant: initial, payeeId: id });

    return (
        <PayeeInput
            value={value.merchant}
            payeeId={value.payeeId}
            aria-label="Payee"
            onChange={(next) => {
                mocks.change(next);
                setValue(next);
            }}
        />
    );
}
async function render(initial = "", id: string | null = null) {
    await act(async () => root.render(<Harness initial={initial} id={id} />));
    const input = container.querySelector("input");
    if (!input) throw new Error("Payee input missing");

    return input;
}
async function type(input: HTMLInputElement, value: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
describe("payee input", () => {
    beforeAll(() => {
        Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
        // Exercise desktop keyboard selection in jsdom's layout-free environment.
        vi.stubGlobal("matchMedia", (media: string) => ({
            media,
            matches: false,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        }));
        HTMLElement.prototype.scrollIntoView = vi.fn();
        HTMLElement.prototype.getAnimations = () => [];
    });
    afterAll(() => vi.unstubAllGlobals());
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.query.mockReturnValue({
            data: { payees: [payee], pagination: { hasMore: false } },
            isFetching: false,
            error: null,
        });
        container = document.createElement("div");
        document.body.append(container);
        root = createRoot(container);
    });
    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
    });
    it("loads suggestions only when the field opens and supports keyboard selection", async () => {
        const input = await render();
        expect(mocks.query).toHaveBeenLastCalledWith(
            { search: "", limit: 30 },
            false,
        );
        await act(async () => {
            input.focus();
            input.dispatchEvent(
                new MouseEvent("mousedown", { bubbles: true, button: 0 }),
            );
        });
        expect(mocks.query).toHaveBeenLastCalledWith(
            { search: "", limit: 30 },
            true,
        );
        await act(async () =>
            input.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "ArrowDown",
                    bubbles: true,
                }),
            ),
        );
        await act(async () =>
            input.dispatchEvent(
                new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
            ),
        );
        expect(mocks.change).toHaveBeenLastCalledWith({
            merchant: "Acme Water",
            payeeId: payee.id,
        });
    });
    it("keeps free text in the draft and removes the old relationship when edited", async () => {
        const input = await render("Acme Water", payee.id);
        await type(input, "New supplier");
        expect(mocks.change).toHaveBeenLastCalledWith({
            merchant: "New supplier",
            payeeId: null,
        });
        await type(input, "");
        expect(mocks.change).toHaveBeenLastCalledWith({
            merchant: "",
            payeeId: null,
        });
    });
    it("retains the existing name when suggestions fail and explains that typing still works", async () => {
        mocks.query.mockReturnValue({
            data: undefined,
            isFetching: false,
            error: new Error("offline"),
        });
        const input = await render("Existing supplier", payee.id);
        await act(async () => {
            input.focus();
            input.dispatchEvent(
                new MouseEvent("mousedown", { bubbles: true, button: 0 }),
            );
        });
        expect(input.value).toBe("Existing supplier");
        expect(document.body.textContent).toContain(
            "You can still enter a payee name",
        );
        expect(mocks.change).not.toHaveBeenCalled();
    });
});
