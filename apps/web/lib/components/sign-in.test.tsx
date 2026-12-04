import { randomUUID, webcrypto } from "node:crypto";

import {
    createCredentialRecipient,
    signInEnvelope,
} from "@repo/shared/recovery-key-transport.ts";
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
    vi.unstubAllGlobals();
});

it.each([
    [null, "/dashboard"],
    ["/settings/application?tab=pro", "/settings/application?tab=pro"],
    [`${window.location.origin}/budget`, "/budget"],
    ["https://untrusted.example.test/bills", "/dashboard"],
    ["//untrusted.example.test/bills", "/dashboard"],
    ["/settings/application?tab=unknown", "/dashboard"],
    ["/dashboard", "/dashboard", 503],
] as const)(
    "preserves sign-in preferences and validates the continuation %s",
    async (requested, expected, status: number = 200) => {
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
        vi.stubGlobal("crypto", webcrypto);
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        const receiver = await createCredentialRecipient(
            "sign-in",
            randomUUID(),
        );
        const preflight = vi.fn(async () =>
            Response.json(receiver.recipient, { status }),
        );
        vi.stubGlobal("fetch", preflight);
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
                await vi.waitFor(() =>
                    expect(auth.toast).toHaveBeenCalledOnce(),
                );
                await Promise.allSettled([auth.toast.mock.lastCall?.[0]]);
            });

            expect(preflight).toHaveBeenCalledExactlyOnceWith(
                "/api/auth/credential-recipient",
                expect.objectContaining({ method: "POST", cache: "no-store" }),
            );
            if (status !== 200) {
                expect(auth.signIn).not.toHaveBeenCalled();
                expect(
                    container.querySelector("#login-error")?.textContent,
                ).toContain("Unable to sign in.");
                return;
            }

            expect(auth.signIn).toHaveBeenCalledExactlyOnceWith("credentials", {
                sealed: expect.any(String),
                callbackUrl: expected,
                redirect: false,
            });
            const envelope = signInEnvelope.parse(
                JSON.parse(auth.signIn.mock.lastCall?.[1].sealed),
            );
            expect(envelope.recipientId).toBe(receiver.recipient.recipientId);
            expect(await receiver.open(envelope)).toEqual({
                username: "Alice",
                password: "fixture-password",
                staySignedIn: false,
            });
            expect(
                container.querySelector("#login-error")?.textContent,
            ).toContain("Incorrect username or password.");
        } finally {
            await act(async () => root.unmount());
            container.remove();
        }
    },
);
