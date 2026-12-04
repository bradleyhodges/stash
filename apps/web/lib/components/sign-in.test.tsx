import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { LoginForm } from "@/app/(routes)/(unauthenticated)/auth/(components)/sign-in";

const auth = vi.hoisted(() => ({ signIn: vi.fn(), toast: vi.fn() }));
vi.mock("@repo/auth/client", () => ({ signIn: auth.signIn }));
vi.mock("sonner", () => ({ toast: { promise: auth.toast } }));

afterEach(() => {
    localStorage.clear();
    window.history.replaceState({}, "", "/");
    vi.clearAllMocks();
});

it.each([
    [null, "/dashboard"],
    ["/settings/application?tab=pro", "/settings/application?tab=pro"],
    [`${window.location.origin}/budget`, "/budget"],
    ["https://untrusted.example.test/bills", "/dashboard"],
    ["//untrusted.example.test/bills", "/dashboard"],
    ["/settings/application?tab=unknown", "/dashboard"],
] as const)(
    "preserves sign-in preferences and validates the continuation %s",
    async (requested, expected) => {
        if (requested)
            window.history.replaceState(
                {},
                "",
                `/auth?${new URLSearchParams({ callbackUrl: requested })}`,
            );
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
            const username =
                container.querySelector<HTMLInputElement>("#username");
            const password =
                container.querySelector<HTMLInputElement>("#password");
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
                container.querySelector("form")?.dispatchEvent(
                    new Event("submit", {
                        bubbles: true,
                        cancelable: true,
                    }),
                );
            });

            expect(auth.signIn).toHaveBeenCalledExactlyOnceWith(
                "credentials",
                expect.objectContaining({
                    username: "Alice",
                    staySignedIn: false,
                    callbackUrl: expected,
                }),
            );
            expect(
                container.querySelector("#login-error")?.textContent,
            ).toContain("Incorrect username or password.");
        } finally {
            await act(async () => root.unmount());
            container.remove();
        }
    },
);
