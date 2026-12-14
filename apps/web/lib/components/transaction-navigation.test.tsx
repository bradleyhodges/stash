import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TransactionsPage } from "../../app/components/wealth/transactions";
import type { TransactionFilterState } from "../../app/components/wealth/transactions/filters";

const mocks = vi.hoisted(() => ({
    params: new URLSearchParams("search=first&range=all"),
    query: vi.fn(),
    replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({
    useSearchParams: () => mocks.params,
    useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock("@/lib/transactions/client", () => ({ useTransactions: mocks.query }));
vi.mock("../../app/components/wealth/transactions/insights", () => ({
    TransactionInsights: () => null,
}));
vi.mock("../../app/components/wealth/transactions/table", () => ({
    TransactionsTable: ({ sample }: { sample?: boolean }) => (
        <span data-testid={sample ? "sample" : "results"} />
    ),
}));
vi.mock("../../app/components/wealth/transactions/pagination", () => ({
    TransactionPagination: () => null,
}));
vi.mock("../../app/components/wealth/transactions/filters", () => ({
    TransactionFilters: ({
        value,
        onChange,
    }: {
        value: TransactionFilterState;
        onChange: (next: TransactionFilterState) => void;
    }) => (
        <button
            type="button"
            data-testid="filters"
            onClick={() => onChange({ ...value, search: "edited" })}
        >
            {value.search}
        </button>
    ),
}));
let root: Root;
let container: HTMLDivElement;
/** Render the page against the current URL without replacing its React root. */
const render = async (): Promise<void> => {
    await act(async () => root.render(<TransactionsPage />));
};

beforeEach(() => {
    mocks.params = new URLSearchParams("search=first&range=all");
    mocks.query.mockReturnValue({
        data: { transactions: [], page: 1, limit: 50, total: 0 },
        error: null,
        isFetching: false,
    });
    mocks.replace.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});
it("applies external URL changes to the query and controls without remounting the page", async () => {
    await render();
    expect(
        container.querySelector<HTMLButtonElement>('[data-testid="filters"]')
            ?.textContent,
    ).toBe("first");
    mocks.params = new URLSearchParams("search=second&range=all&page=2");
    await render();
    expect(mocks.query).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "second", page: 2 }),
    );
    expect(
        container.querySelector<HTMLButtonElement>('[data-testid="filters"]')
            ?.textContent,
    ).toBe("second");
    mocks.params = new URLSearchParams("search=first&range=all");
    await render();
    expect(mocks.query).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "first", page: 1 }),
    );
});
it("keeps cached transactions usable unless they belong to a previous filter", async () => {
    mocks.query.mockReturnValue({ isFetching: true });
    await render();
    expect(
        container.querySelector(
            '[inert][aria-hidden="true"] [data-testid="sample"]',
        ),
    ).not.toBeNull();
    expect(container.querySelector("[skullet-status]")?.textContent).toBe(
        "Loading transactions…",
    );

    // The filter controls stay active while the previous page is visible
    const updating = {
        data: {
            transactions: [{ id: "record" }],
            page: 1,
            limit: 50,
            total: 1,
        },
        isFetching: true,
    };
    mocks.query.mockReturnValue({ ...updating, isPlaceholderData: true });
    await render();
    expect(
        container.querySelector('[inert] [data-testid="results"]'),
    ).not.toBeNull();
    expect(
        container.querySelector('[inert] [data-testid="filters"]'),
    ).toBeNull();
    expect(container.querySelector("[skullet-status]")).toBeNull();

    // A refresh of the same results never locks the row or mounts a new skeleton
    mocks.query.mockReturnValue({ ...updating, isPlaceholderData: false });
    await render();
    expect(
        container.querySelector('[data-testid="results"]')?.closest("[inert]"),
    ).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
        "Updating transactions",
    );

    mocks.query.mockReturnValue({
        ...updating,
        isFetching: false,
        error: new Error("Offline"),
    });
    await render();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "last loaded information",
    );
    expect(container.querySelector('[data-testid="results"]')).not.toBeNull();
});

it("updates client filter history without a server-component navigation", async () => {
    const history = vi
        .spyOn(window.history, "replaceState")
        .mockImplementation(() => undefined);
    await render();
    await act(async () =>
        container
            .querySelector<HTMLButtonElement>('[data-testid="filters"]')
            ?.click(),
    );
    expect(history).toHaveBeenCalledWith(
        null,
        "",
        expect.stringContaining("search=edited"),
    );
    expect(mocks.replace).not.toHaveBeenCalled();
});
