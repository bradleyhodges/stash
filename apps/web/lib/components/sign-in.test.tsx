import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { LoginForm } from "@/app/(routes)/(unauthenticated)/auth/(components)/sign-in";

const auth = vi.hoisted(() => ({ signIn: vi.fn(), toast: vi.fn() }));
vi.mock("@repo/auth/client", () => ({ signIn: auth.signIn }));
vi.mock("sonner", () => ({ toast: { promise: auth.toast } }));

afterEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
});

it("restores the remembered username and submits the session preference without overwriting credential errors", async () => {
    localStorage.setItem("savedUsername", "Alice");
    auth.signIn.mockResolvedValue({
        ok: false,
        status: 401,
        error: "Invalid credentials.",
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
        await act(async () =>
            root.render(<LoginForm callbackUrl="/dashboard" />),
        );
        const username = container.querySelector<HTMLInputElement>("#username");
        const password = container.querySelector<HTMLInputElement>("#password");
        const staySignedIn =
            container.querySelector<HTMLElement>("#stay-signed-in");
        expect(username?.value).toBe("Alice");
        expect(localStorage.getItem("savedUsername")).toBe("Alice");

        await act(async () => {
            staySignedIn?.click();
            Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value",
            )?.set?.call(password, "fixture-password");
            password?.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => {
            container
                .querySelector("form")
                ?.dispatchEvent(
                    new Event("submit", { bubbles: true, cancelable: true }),
                );
        });

        expect(auth.signIn).toHaveBeenCalledExactlyOnceWith(
            "credentials",
            expect.objectContaining({ username: "Alice", staySignedIn: false }),
        );
        expect(container.querySelector("#login-error")?.textContent).toContain(
            "Incorrect username or password.",
        );
    } finally {
        await act(async () => root.unmount());
        container.remove();
    }
});
