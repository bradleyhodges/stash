import { randomUUID, webcrypto } from "node:crypto";

import {
    createCredentialRecipient,
    credentialEnvelope,
} from "@repo/shared/recovery-key-transport.ts";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useFormContext } from "react-hook-form";
import { afterEach, expect, it, vi } from "vitest";

import { FinishStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/finish";
import { ProgressStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/progress";
import { RedBarkStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/redbark";
import { ServicesModeStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/services-mode";
import { SetupForm } from "@/app/(routes)/(unauthenticated)/setup/form";
import { SetupAccessGate } from "@/app/components/setup/access-gate";
import { useSetupStore } from "@/app/state/setup";

const { signIn, replace } = vi.hoisted(() => ({
    signIn: vi.fn(),
    replace: vi.fn(),
}));
vi.mock("@repo/auth/client", () => ({ signIn }));
vi.mock("@/app/components/setup/redbark-steps", () => ({
    RedBarkSteps: () => null,
}));
vi.mock("next/navigation", () => {
    const router = { replace };

    return { useRouter: () => router };
});
vi.mock("@repo/design-system/fonts", () => ({
    font: {
        inter: { className: "inter" },
        figtree: { className: "figtree" },
        GeistMono: { className: "mono" },
    },
}));
const open = {
    configured: false,
    csrfToken: "setup-token",
    defaults: {
        currency: "AUD",
        timezone: "Australia/Perth",
        holidaysCountry: "AU",
        holidaysState: "WA",
    },
    redbarkManaged: false,
    redbarkConfigured: true,
};
const values = {
    name: "Bradley",
    username: "bradley",
    email: "bradley@example.com",
    password: "  twelve characters  ",
    confirmPassword: "  twelve characters  ",
    acceptFinancialAdvice: true,
    currency: "AUD",
    timezone: "Australia/Perth",
    yearOfBirth: "1990",
    holidaysCountry: "AU",
    holidaysState: "WA",
    redbarkApiKey: "",
    servicesMode: "manual",
    stashProProductKey: "",
    manualServices: {
        coinmarketcapApiKey: "",
        goldapiApiKey: "",
        openaiApiKey: "",
    },
};
const response = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

/** Receive the product key with the same HPKE handshake as the setup API. */
const mockProtectedSetup = async (
    fetcher: (url: string) => Promise<Response>,
) => {
    vi.stubGlobal("crypto", webcrypto);
    const receiver = await createCredentialRecipient("setup-pro", randomUUID());
    const submitted = vi.fn();
    vi.stubGlobal("fetch", async (url: string, options?: RequestInit) => {
        if (url.endsWith("/provision/recipient"))
            return response(receiver.recipient);
        if (url.endsWith("/provision")) {
            const body = String(options?.body);
            const envelope = credentialEnvelope.parse(
                JSON.parse(body).stashProProductKey,
            );
            expect(envelope.recipientId).toBe(receiver.recipient.recipientId);
            submitted(body, await receiver.open(envelope));
        }
        return fetcher(url);
    });
    return submitted;
};
let root: Root | undefined;
let container: HTMLDivElement;
afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    container?.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    signIn.mockReset();
    replace.mockReset();
    useSetupStore.setState({ currentStep: 1 });
});
async function render(
    node: ReactNode = (
        <SetupForm>
            <p>Setup fields</p>
        </SetupForm>
    ),
) {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(node));
}
async function visible(text: string) {
    await act(async () => {
        await vi.waitFor(() => expect(container.textContent).toContain(text));
    });
}
function Probe({ pro = false }: { pro?: boolean }) {
    const form = useFormContext();
    const step = useSetupStore((state) => state.currentStep);

    return (
        <>
            <p>Setup fields</p>
            <button
                type="button"
                onClick={() => {
                    form.reset({
                        ...values,
                        ...(pro
                            ? {
                                  servicesMode: "stash-pro",
                                  stashProProductKey:
                                      "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
                              }
                            : {}),
                    });
                    useSetupStore.setState({ currentStep: 7 });
                }}
            >
                Fill setup
            </button>
            <button type="submit">Create instance</button>
            <input type="password" {...form.register("password")} />
            {step === 8 && <ProgressStep />}
            {step === 9 && <FinishStep />}
        </>
    );
}
async function click(text: string, afterClick?: () => Promise<unknown>) {
    const button = [...container.querySelectorAll("button")].find(
        (node) => node.textContent === text,
    );
    expect(button).toBeTruthy();
    await act(async () => {
        button?.click();
        await afterClick?.();
    });
}

it("gates setup on real status and redirects an already configured instance without exposing fields", async () => {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => response({ configured: true })),
    );
    await render();
    await act(async () => {
        await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/auth"));
    });
    expect(container.textContent).not.toContain("Setup fields");
});

it("uses setup CSRF, preserves password spaces, signs in after creation, and clears transient form secrets", async () => {
    const request = vi.fn(async (url: string) =>
        response(
            url.endsWith("/provision")
                ? { created: true, pro: "not_requested" }
                : open,
            url.endsWith("/provision") ? 201 : 200,
        ),
    );
    vi.stubGlobal("fetch", request);
    signIn.mockResolvedValue({ ok: true, error: null });
    await render(
        <SetupForm>
            <Probe />
        </SetupForm>,
    );
    await visible("Setup fields");
    await click("Fill setup");
    await click("Create instance");
    await act(async () => {
        await vi.waitFor(() => expect(signIn).toHaveBeenCalled());
    });
    const call = request.mock.calls.find(([url]) =>
        url.endsWith("/provision"),
    ) as unknown as [string, RequestInit];
    expect(call[1].headers).toMatchObject({
        "X-Stash-Setup-Token": "setup-token",
    });
    expect(JSON.parse(String(call[1].body))).toMatchObject({
        password: values.password,
        yearOfBirth: 1990,
        email: values.email,
    });
    expect(JSON.parse(String(call[1].body))).not.toHaveProperty(
        "confirmPassword",
    );
    expect(signIn).toHaveBeenCalledWith(
        "credentials",
        expect.objectContaining({
            username: values.username,
            password: values.password,
            redirect: false,
        }),
    );
    expect(replace).toHaveBeenCalledWith("/dashboard");
    expect(
        container.querySelector<HTMLInputElement>('input[name="password"]')
            ?.value ?? "",
    ).toBe("");
});

it("validates a saved Redbark key explicitly and ignores a late response after the input changes", async () => {
    let finish: ((value: Response) => void) | undefined;
    const request = vi.fn(async (url: string, _options?: RequestInit) =>
        url.endsWith("/redbark")
            ? new Promise<Response>((resolve) => {
                  finish = resolve;
              })
            : response(open),
    );
    vi.stubGlobal("fetch", request);
    await render(
        <SetupForm>
            <RedBarkStep />
        </SetupForm>,
    );
    await visible("Redbark API Key");
    expect(
        request.mock.calls.filter(([url]) => url.endsWith("/redbark")),
    ).toHaveLength(0);
    await click("Validate API key");
    const call = request.mock.calls.find(([url]) => url.endsWith("/redbark"));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ apiKey: "" });
    const input = container.querySelector<HTMLInputElement>(
        'input[name="redbarkApiKey"]',
    );
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input, "different_key");
        input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => finish?.(response({ valid: true })));
    expect(useSetupStore.getState().nextButtonDisabled).toBe(true);
    expect(container.textContent).not.toContain("API key verified");
    expect(input?.value).toBe("different_key");
});

it("keeps the created account usable when Pro activation needs attention", async () => {
    const submitted = await mockProtectedSetup(async (url) =>
        url.endsWith("/provision")
            ? response({ created: true, pro: "needs_attention" })
            : response(open),
    );
    signIn.mockResolvedValue({ ok: true });
    await render(
        <SetupForm>
            <Probe pro />
        </SetupForm>,
    );
    await visible("Setup fields");
    await click("Fill setup");
    await click("Create instance", () =>
        vi.waitFor(() => expect(submitted).toHaveBeenCalledOnce()),
    );
    await visible("Your account was created. Stash Pro needs attention");
    const [body, key] = submitted.mock.calls[0];
    expect(key).toBe("ABCDE-FGHIJ-KLMNO-PQRST-UVWXY");
    expect(body).not.toContain(key);
    expect(replace).not.toHaveBeenCalled();
    expect(
        container.querySelector('a[href="/settings/application#pro"]'),
    ).toBeTruthy();
    expect(
        container.querySelector<HTMLInputElement>('input[name="password"]')
            ?.value,
    ).toBe("");
});

it("keeps manual setup available when the browser is open over remote HTTP", async () => {
    vi.stubGlobal("location", new URL("http://stash.example.test"));
    vi.stubGlobal("fetch", async () => response(open));
    await render(
        <SetupForm>
            <ServicesModeStep />
        </SetupForm>,
    );
    await visible(
        "Open Stash over HTTPS or on localhost to activate Stash Pro",
    );
    const choices = [...container.querySelectorAll("button")];
    expect(
        choices.find((choice) => choice.textContent?.includes("Stash Pro"))
            ?.disabled,
    ).toBe(true);
    expect(
        choices.find((choice) => choice.textContent?.includes("Manual setup"))
            ?.disabled,
    ).toBe(false);
});

it("recovers a lost creation response using status and sign-in without sending a duplicate provision", async () => {
    let configured = false;
    const request = vi.fn(async (url: string) => {
        if (url.endsWith("/provision")) {
            configured = true;
            throw new TypeError("private provider failure");
        }

        return response(configured ? { configured: true } : open);
    });
    vi.stubGlobal("fetch", request);
    signIn.mockResolvedValue({ ok: true });
    await render(
        <SetupForm>
            <Probe />
        </SetupForm>,
    );
    await visible("Setup fields");
    await click("Fill setup");
    await click("Create instance");
    await visible("This instance is configured and you are signed in");
    await click("Create instance");
    expect(
        request.mock.calls.filter(([url]) => url.endsWith("/provision")),
    ).toHaveLength(1);
    expect(signIn).toHaveBeenCalledOnce();
    expect(container.textContent).not.toContain("private provider failure");
});

it("requires status recovery after an unknown outcome and refreshes the CSRF token without losing the draft", async () => {
    let writes = 0;
    let statusFails = true;
    const request = vi.fn(async (url: string, _options?: RequestInit) => {
        if (url.endsWith("/provision")) {
            writes++;
            throw new TypeError("network lost");
        }
        if (!writes) return response(open);

        return statusFails
            ? response({ error: "private database error" }, 503)
            : response({ ...open, csrfToken: "new-token" });
    });
    vi.stubGlobal("fetch", request);
    await render(
        <SetupForm>
            <Probe />
        </SetupForm>,
    );
    await visible("Setup fields");
    await click("Fill setup");
    await click("Create instance");
    await visible("We could not confirm whether setup completed");
    await click("Create instance");
    expect(writes).toBe(1);
    statusFails = false;
    await click("Check setup status");
    await visible("No completed setup was found");
    expect(
        container.querySelector<HTMLInputElement>('input[name="password"]')
            ?.value,
    ).toBe(values.password);
    await click("Create instance");
    const posts = request.mock.calls.filter(([url]) =>
        url.endsWith("/provision"),
    );
    expect(posts).toHaveLength(2);
    expect(posts[1][1]?.headers).toMatchObject({
        "X-Stash-Setup-Token": "new-token",
    });
    expect(container.textContent).not.toContain("private database error");
});

it("does not sign in or navigate after leaving while provisioning is pending", async () => {
    let finish: ((value: Response) => void) | undefined;
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
            url.endsWith("/provision")
                ? new Promise<Response>((resolve) => {
                      finish = resolve;
                  })
                : response(open),
        ),
    );
    await render(
        <SetupForm>
            <Probe />
        </SetupForm>,
    );
    await visible("Setup fields");
    await click("Fill setup");
    await click("Create instance");
    await act(async () => root?.unmount());
    root = undefined;
    await act(async () =>
        finish?.(response({ created: true, pro: "not_requested" })),
    );
    expect(signIn).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});

it("guards the auth entry with real setup status and offers retry without exposing fields on read errors", async () => {
    let fail = true;
    vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
            fail
                ? response({ error: "secret database path" }, 503)
                : response(open),
        ),
    );
    await render(
        <SetupAccessGate mode="auth">
            <p>Sign-in fields</p>
        </SetupAccessGate>,
    );
    await visible("Setup is temporarily unavailable");
    expect(container.textContent).not.toContain("Sign-in fields");
    expect(container.textContent).not.toContain("secret database path");
    fail = false;
    await click("Try again");
    await act(async () => {
        await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/setup"));
    });
});

it("validates an environment-managed saved key with blank input and prevents duplicate validation requests", async () => {
    let finish: ((value: Response) => void) | undefined;
    const request = vi.fn(async (url: string, _options?: RequestInit) =>
        url.endsWith("/redbark")
            ? new Promise<Response>((resolve) => {
                  finish = resolve;
              })
            : response({ ...open, redbarkManaged: true }),
    );
    vi.stubGlobal("fetch", request);
    await render(
        <SetupForm>
            <RedBarkStep />
        </SetupForm>,
    );
    await visible("Redbark API Key");
    expect(
        container.querySelector<HTMLInputElement>('input[name="redbarkApiKey"]')
            ?.disabled,
    ).toBe(true);
    await click("Validate API key");
    await click("Validating API key…");
    const posts = request.mock.calls.filter(([url]) =>
        url.endsWith("/redbark"),
    );
    expect(posts).toHaveLength(1);
    expect(JSON.parse(String(posts[0][1]?.body))).toEqual({ apiKey: "" });
    await act(async () => finish?.(response({ valid: true })));
    await visible("API key verified");
    expect(useSetupStore.getState().nextButtonDisabled).toBe(false);
});

it("refreshes an expired Redbark setup token without discarding the entered key", async () => {
    let reads = 0;
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (url.endsWith("/status"))
            return response({
                ...open,
                csrfToken: ++reads === 1 ? "setup-token" : "fresh-token",
            });

        return new Headers(options?.headers).get("X-Stash-Setup-Token") ===
            "fresh-token"
            ? response({ valid: true })
            : response({ code: "csrf_invalid", error: "private cookie" }, 403);
    });
    vi.stubGlobal("fetch", request);
    await render(
        <SetupForm>
            <RedBarkStep />
        </SetupForm>,
    );
    await visible("Redbark API Key");
    const input = container.querySelector<HTMLInputElement>(
        'input[name="redbarkApiKey"]',
    );
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input, "entered_key");
        input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Validate API key");
    await act(async () => {
        await vi.waitFor(() => expect(reads).toBe(2));
    });
    expect(input?.value).toBe("entered_key");
    expect(container.textContent).not.toContain("private cookie");
    await click("Validate API key");
    await visible("API key verified");
});

it("shows sign-in recovery after confirmed creation when automatic authentication fails", async () => {
    const request = vi.fn(async (url: string) =>
        response(
            url.endsWith("/provision")
                ? { created: true, pro: "needs_attention" }
                : open,
        ),
    );
    const submitted = await mockProtectedSetup(request);
    signIn.mockResolvedValue({
        ok: false,
        status: 401,
        error: "private auth detail",
    });
    await render(
        <SetupForm>
            <Probe pro />
        </SetupForm>,
    );
    await visible("Setup fields");
    await click("Fill setup");
    await click("Create instance", () =>
        vi.waitFor(() => expect(submitted).toHaveBeenCalledOnce()),
    );
    await visible("Automatic sign-in could not be completed");
    expect(container.querySelector('a[href="/auth"]')).toBeTruthy();
    expect(
        container.querySelector<HTMLInputElement>('input[name="password"]')
            ?.value,
    ).toBe("");
    expect(container.textContent).not.toContain("private auth detail");
    await click("Create instance");
    expect(
        request.mock.calls.filter(([url]) => url.endsWith("/provision")),
    ).toHaveLength(1);
});
