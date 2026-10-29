import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LoginForm } from "../../app/(routes)/(unauthenticated)/auth/(components)/sign-in";

const auth = vi.hoisted(() => ({ signIn: vi.fn() }));
vi.mock("@repo/auth/client", () => auth);
vi.mock("@repo/design-system/fonts", () => ({
    font: { figtree: { className: "font-figtree" } },
}));

let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    auth.signIn.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<LoginForm callbackUrl="/" />));
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

async function submit() {
    await act(async () =>
        container
            .querySelector("form")
            ?.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
    );
}
async function fill(id: string, value: string) {
    const input = container.querySelector<HTMLInputElement>(`#${id}`);
    if (!input) throw new Error(`Missing ${id}`);
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

it("shows missing credential errors before making an authentication request", async () => {
    await submit();
    expect(auth.signIn).not.toHaveBeenCalled();
    expect(container.querySelectorAll('[aria-invalid="true"]')).toHaveLength(2);
    await fill("username", "test-user");
    expect(
        container.querySelector("#username")?.getAttribute("aria-invalid"),
    ).toBe("false");
});

it("retains credentials and shows a safe error after rejected authentication", async () => {
    auth.signIn.mockResolvedValue({ ok: false, error: "CredentialsSignin" });
    await fill("username", "test-user");
    await fill("password", "test-password");
    await submit();
    expect(auth.signIn).toHaveBeenCalledWith(
        "credentials",
        expect.objectContaining({ redirect: false, callbackUrl: "/" }),
    );
    expect(container.querySelector("#login-error")?.textContent).toBe(
        "Unable to sign in. Check your username and password.",
    );
    expect(container.querySelector<HTMLInputElement>("#username")?.value).toBe(
        "test-user",
    );
    expect(
        container.querySelector<HTMLButtonElement>('button[type="submit"]')
            ?.disabled,
    ).toBe(false);
});
