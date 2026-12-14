import type {
    CategoryGroup,
    CategoryItem,
} from "@repo/shared/transactions/categories";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Categories } from "@/app/components/settings/preferences/categories";

const mutation = {
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    reset: vi.fn(),
    isPending: false,
};
const groceries: CategoryItem = {
    id: "groceries",
    name: "Groceries",
    parentId: "home",
    icon: "🛒",
    tablerIcon: null,
    colour: "#fA3",
    linked: false,
    sources: [],
};
const groups: CategoryGroup[] = [
    {
        ...groceries,
        id: "home",
        name: "Home",
        parentId: null,
        categories: [
            groceries,
            { ...groceries, id: "rent", name: "Rent", colour: "#114df7" },
        ],
    },
    {
        ...groceries,
        id: "travel",
        name: "Travel",
        parentId: null,
        categories: [
            {
                ...groceries,
                id: "flights",
                name: "Flights",
                parentId: "travel",
            },
        ],
    },
];

vi.mock("@/lib/wealth/categories", () => ({
    useCategories: () => ({ data: groups }),
    useCategoryCommand: () => mutation,
}));

type SortableRow = {
    id: string;
    type: string;
    data: { parentId?: string };
    index: number;
};

type Drop = {
    canceled: boolean;
    operation: { source: SortableRow; target: SortableRow };
};

// Replace only pointer hit testing in jsdom. Use the rendered rows and dnd-kit's real move helper
const rows = new Map<string, SortableRow>();
let drop: (event: Drop) => void;
vi.mock("@dnd-kit/react", () => ({
    DragDropProvider: ({
        children,
        onDragEnd,
    }: {
        children: ReactNode;
        onDragEnd: typeof drop;
    }) => {
        drop = onDragEnd;
        return children;
    },
}));
vi.mock("@dnd-kit/react/sortable", () => ({
    useSortable: (row: SortableRow) => {
        rows.set(row.id, row);
        return {};
    },
}));

let root: Root;
let host: HTMLDivElement;

beforeEach(async () => {
    vi.clearAllMocks();
    mutation.mutateAsync.mockResolvedValue(groups);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root.render(<Categories />));
});

afterEach(async () => {
    await act(async () => root.unmount());
    rows.clear();
    host.remove();
});

it.each([
    { targetId: "rent", parentId: "home", index: 1 },
    { targetId: "flights", parentId: "travel", index: 0 },
    { targetId: "travel", parentId: "travel", index: 1 },
])(
    "moves a category onto $targetId using the destination group and index",
    ({ targetId, parentId, index }) => {
        const source = rows.get(groceries.id);
        const target = rows.get(targetId);
        if (!source || !target) throw new Error("Missing sortable row");

        drop({ canceled: false, operation: { source, target } });

        expect(mutation.mutate).toHaveBeenCalledExactlyOnceWith({
            action: "move",
            id: groceries.id,
            parentId,
            index,
        });
    },
);

it("leaves the catalogue untouched on a cancelled cross-group drag", () => {
    const source = rows.get(groceries.id);
    const target = rows.get("flights");
    if (!source || !target) throw new Error("Missing sortable row");

    drop({ canceled: true, operation: { source, target } });

    expect(mutation.mutate).not.toHaveBeenCalled();
});

it.each([
    { name: "Groceries", colour: "#ffAA33" },
    { name: "Rent", colour: "#114df7" },
])(
    "preserves the icon and imported colour when renaming $name",
    async ({ name, colour }) => {
        const edit = host.querySelector<HTMLButtonElement>(
            `button[aria-label="Edit ${name} category"]`,
        );
        await act(async () => edit?.click());
        const input = document.querySelector<HTMLInputElement>(
            '[role="dialog"] input[name="name"]',
        );
        if (!input?.form) throw new Error("Missing category name field");

        // Edit the existing form without opening either appearance picker
        input.value = "Updated name";
        await act(async () => {
            input.dispatchEvent(new Event("input", { bubbles: true }));
            input.form?.requestSubmit();
        });

        expect(mutation.mutateAsync).toHaveBeenCalledExactlyOnceWith({
            action: "save",
            id: name.toLowerCase(),
            name: "Updated name",
            parentId: "home",
            icon: groceries.icon,
            tablerIcon: null,
            colour,
        });
    },
);
