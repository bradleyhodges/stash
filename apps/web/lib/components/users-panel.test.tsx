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
    const element = [
        ...container.querySelectorAll(
            'ol[aria-label="Application users"] > li',
        ),
    ].find((item) => item.querySelector("strong")?.textContent?.includes(name));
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
        expect(own.textContent).toContain("You");
        expect(own.textContent).toContain("Admin");
        expect(own.querySelectorAll("button")).toHaveLength(0);

        const other = row("Person");
        expect(other.textContent).not.toContain("You");
        expect(other.querySelectorAll("button")).toHaveLength(2);
        expect(other.querySelector("button button")).toBeNull();
        const [otherRole, otherUpdate] = other.querySelectorAll("button");
        expect(otherRole?.disabled).toBe(false);
        expect(otherUpdate?.disabled).toBe(false);
        expect(otherUpdate?.getAttribute("aria-label")).toBe(
            "Update role for person",
        );
        await act(async () => otherUpdate?.click());
        expect(action).toHaveBeenCalledWith(
            { action: "role", userId: "person", role: "user" },
            "Role updated.",
        );
    });
});
