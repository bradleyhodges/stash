import type { AdminSettingsState } from "@repo/notifications/store";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UsersPanel } from "../../app/components/settings/application/users-panel";

let root: Root;
let container: HTMLDivElement;
const state = {
    users: [
        {
            id: "person",
            username: "person",
            name: "Person",
            email: "person@example.com",
            role: "admin",
            isCurrentUser: false,
        },
        {
            id: "self",
            username: "self",
            name: "Self",
            email: "self@example.com",
            role: "admin",
            isCurrentUser: true,
        },
    ],
    userCount: 2,
} as unknown as AdminSettingsState;

beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

function row(name: string) {
    const element = [...container.querySelectorAll("tr")].find((item) =>
        item.querySelector("strong")?.textContent?.includes(name),
    );
    if (!element) throw new Error(`Missing row: ${name}`);

    return element;
}

describe("application users", () => {
    it("prevents administrators from changing their own role", async () => {
        const action = vi.fn();
        await act(async () =>
            root.render(
                <UsersPanel
                    state={state}
                    page={1}
                    onPage={vi.fn()}
                    // A draft for the current user must still not be submittable.
                    roles={{ self: "user", person: "user" }}
                    onRoleChange={vi.fn()}
                    busy={false}
                    action={action}
                    heading={null}
                />,
            ),
        );
        const own = row("Self");
        expect(own.textContent).toContain("(you)");
        expect(own.textContent).toContain(
            "Another administrator must change your role",
        );
        const [ownRole, ownUpdate] = own.querySelectorAll("button");
        expect(ownRole?.disabled).toBe(true);
        expect(ownUpdate?.disabled).toBe(true);

        const other = row("Person");
        expect(other.textContent).not.toContain("(you)");
        const [otherRole, otherUpdate] = other.querySelectorAll("button");
        expect(otherRole?.disabled).toBe(false);
        expect(otherUpdate?.disabled).toBe(false);
        await act(async () => otherUpdate?.click());
        expect(action).toHaveBeenCalledWith(
            { action: "role", userId: "person", role: "user" },
            "Role updated.",
        );
    });
});
