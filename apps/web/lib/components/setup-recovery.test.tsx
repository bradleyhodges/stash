import { randomUUID, webcrypto } from "node:crypto";
import {
    createRecoveryStartRecipient,
    recoveryStartEnvelope,
} from "@repo/shared/recovery-key-transport.ts";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { SetupForm } from "@/app/(routes)/(unauthenticated)/setup/form";
import {
    RestoreProStep,
    RestoreUploadStep,
} from "@/app/components/setup/restore-step";
import { setRemoteHttpOrigin } from "./remote-http";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => {
    const router = { replace };
    return { useRouter: () => router };
});
vi.mock("@repo/auth/client", () => ({ signIn: vi.fn() }));
const open = {
    configured: false,
    csrfToken: "signed-setup-token",
    recoveryAvailable: true,
    defaults: {
        currency: "AUD",
        timezone: "Australia/Perth",
        holidaysCountry: "AU",
        holidaysState: "WA",
    },
    redbarkManaged: false,
    redbarkConfigured: false,
};
const id = "17d53889-f910-4d23-a736-972b6b6cbd86";
const response = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });
let root: Root | undefined, container: HTMLDivElement;
afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    container?.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    replace.mockReset();
});

/** Hold a response until the test has exercised a competing UI action. */
const deferred = <T,>() => {
    let complete: ((value: T) => void) | undefined;
    const promise = new Promise<T>((resolve) => {
        complete = resolve;
    });
    return {
        promise,
        resolve: (value: T): void => {
            if (!complete)
                throw new Error("Deferred response was not initialized");
            complete(value);
        },
    };
};

/** Exercise browser sealing with a fresh recipient for each simulated admission. */
const mockRecoveryFetch = (
    fetcher: (url: string, init?: RequestInit) => Promise<Response>,
    recipientFailure?: () => Response | undefined,
) => {
    const submitted = deferred<void>();
    const inputs: unknown[] = [];
    let receiver:
        | Awaited<ReturnType<typeof createRecoveryStartRecipient>>
        | undefined;
    vi.stubGlobal("crypto", webcrypto);
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
        if (url.endsWith("/recipient")) {
            expect(init?.headers).toEqual({
                "X-Stash-Setup-Token": "signed-setup-token",
            });
            const failure = recipientFailure?.();
            if (failure) return failure;
            receiver = await createRecoveryStartRecipient(randomUUID());
            return response(receiver.recipient);
        }
        if (!url.endsWith("/begin")) return fetcher(url, init);

        try {
            const current = receiver;
            receiver = undefined;
            const envelope = recoveryStartEnvelope.parse(
                JSON.parse(String(init?.body)),
            );
            expect(current?.recipient.recipientId).toBe(envelope.recipientId);
            inputs.push(await current?.open(envelope));
            return await fetcher(url, init);
        } finally {
            submitted.resolve();
        }
    });
    return { inputs, submitted: submitted.promise };
};

/** Render existing setup context and real input/button components. */
const render = async (node: ReactNode = <RestoreUploadStep />) => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<SetupForm>{node}</SetupForm>));
    await act(async () => {
        await vi.waitFor(() =>
            expect(container.textContent).not.toContain(
                "Checking recovery progress",
            ),
        );
    });
};
const click = async (text: string, submitted?: Promise<void>) => {
    const button = [...container.querySelectorAll("button")].find(
        (entry) => entry.textContent === text,
    );
    expect(button).toBeTruthy();
    await act(async () => {
        button?.click();
        await submitted;
    });
};
const fileInput = (label: string): HTMLInputElement => {
    const element = [...container.querySelectorAll("label")].find((entry) =>
        entry.textContent?.includes(label),
    );
    const input = document.getElementById(element?.htmlFor ?? "");
    if (!(input instanceof HTMLInputElement))
        throw new Error(`Missing ${label} input`);
    return input;
};
const choose = (label: string, file: File): HTMLInputElement => {
    const input = fileInput(label);
    Object.defineProperty(input, "files", {
        configurable: true,
        value: [file],
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return input;
};
const keyFile = (version = 1) => {
    const json = JSON.stringify({
        version,
        id: "12".repeat(32),
        key: "ab".repeat(32),
        createdAt: "2026-10-01T00:00:00.000Z",
    });
    const file = new File([json], "stash-recovery-key.json", {
        type: "application/json",
    });
    Object.defineProperty(file, "text", { value: async () => json });
    return file;
};

it.each([
    { source: "file", step: <RestoreUploadStep /> },
    { source: "Stash Pro", step: <RestoreProStep /> },
])(
    "keeps $source recovery inputs off the remote HTTP page",
    async ({ step }) => {
        setRemoteHttpOrigin();

        const fetcher = vi.fn(async (url: string) =>
            url === "/_core/setup/status"
                ? response(open)
                : response({ operation: null }),
        );
        vi.stubGlobal("fetch", fetcher);

        await render(step);
        expect(container.querySelector("[role=alert]")?.textContent).toContain(
            "Open Stash over HTTPS or on localhost",
        );
        expect(container.querySelector("input")).toBeNull();
        await click("Check progress");
        expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
            "/_core/setup/status",
            "/_core/setup/recovery/status",
            "/_core/setup/recovery/status",
        ]);
    },
);

it("streams the selected File, keeps keys out of URLs/storage and shows original-account sign-in", async () => {
    let operation: object | null = null;
    const requests: { url: string; init?: RequestInit }[] = [];
    const store = vi.spyOn(Storage.prototype, "setItem");
    const { inputs, submitted } = mockRecoveryFetch(async (url, init) => {
        requests.push({ url, init });
        if (url === "/_core/setup/status") return response(open);
        if (url.endsWith("/begin")) {
            operation = {
                id,
                source: "upload",
                phase: "awaiting_upload",
                totalBytes: 4,
            };
            return response(operation, 202);
        }
        if (url.endsWith("/upload")) {
            operation = {
                id,
                source: "upload",
                phase: "validating",
                totalBytes: 4,
            };
            return response(operation, 202);
        }
        return response({ operation });
    });
    await render();
    const archive = new File(["data"], "backup.stashbackup");
    choose("Stash backup", archive);
    choose("Recovery key file", keyFile(2));
    await click("Restore backup", submitted);
    const begin = requests.find((entry) => entry.url.endsWith("/begin"));
    expect(String(begin?.init?.body)).not.toContain("ab".repeat(32));
    expect(inputs).toEqual([
        {
            source: "upload",
            encryptionKey: "ab".repeat(32),
            archiveSize: 4,
        },
    ]);
    expect(begin?.init?.headers).toEqual({
        "Content-Type": "application/json",
        "X-Stash-Setup-Token": "signed-setup-token",
    });
    expect(
        requests.find((entry) => entry.url.endsWith("/upload"))?.init?.body,
    ).toBe(archive);
    expect(requests.every((entry) => !entry.url.includes("abababab"))).toBe(
        true,
    );
    expect(store).not.toHaveBeenCalled();
    expect(container.textContent).toContain(
        "Checking the backup and recovery key",
    );
    operation = { id, source: "upload", phase: "completed" };
    await click("Check progress");
    expect(container.textContent).toContain(
        "account and password from your original instance",
    );
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/auth");
    expect(container.querySelector('input[type="password"]')).toBeNull();
});

it("uses a canonical Pro product key and retains a safe draft on a known rejection", async () => {
    const requests: RequestInit[] = [];
    const { inputs, submitted } = mockRecoveryFetch(async (url, init) => {
        if (url === "/_core/setup/status") return response(open);
        if (url.endsWith("/begin")) {
            if (init) requests.push(init);
            return response(
                {
                    code: "wrong_key",
                    error: "raw secret must never render",
                },
                400,
            );
        }
        return response({ operation: null });
    });
    await render(<RestoreProStep />);
    const input = fileInput("Stash Pro product key");
    input.value = " abcdefghijklmnopqrstuvwxy ";
    await click("Restore backup", submitted);
    expect(String(requests[0]?.body)).not.toContain(
        "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
    );
    expect(inputs).toEqual([
        {
            source: "pro",
            encryptionKey: "",
            productKey: "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
        },
    ]);
    expect(input.value).toBe(" abcdefghijklmnopqrstuvwxy ");
    expect(container.textContent).toContain("matching key");
    expect(container.textContent).not.toContain("raw secret");
});

it("resumes an existing operation and trusts a completed cancel response instead of claiming cancellation", async () => {
    let operation: object = { id, source: "pro", phase: "restoring" };
    const begin = vi.fn();
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
            if (url === "/_core/setup/status") return response(open);
            if (url.endsWith("/begin")) begin();
            if (url.endsWith("/cancel")) {
                operation = { id, source: "pro", phase: "completed" };
                return response(operation);
            }
            return response({ operation });
        }),
    );
    await render(<RestoreProStep />);
    expect(container.textContent).toContain("Restoring your accounts");
    expect(container.querySelector('input[type="password"]')).toBeNull();
    await click("Cancel recovery");
    expect(container.textContent).toContain("Your Stash is restored");
    expect(container.textContent).not.toContain("Recovery was cancelled");
    expect(begin).not.toHaveBeenCalled();
});

it("unknown admission outcomes require a status check before another attempt", async () => {
    const begin = vi.fn();
    const { submitted } = mockRecoveryFetch(async (url) => {
        if (url === "/_core/setup/status") return response(open);
        if (url.endsWith("/begin")) {
            begin();
            throw new Error("network failure");
        }
        return response({ operation: null });
    });
    await render();
    choose("Stash backup", new File(["data"], "backup.stashbackup"));
    await click("Restore backup", submitted);
    const button = [...container.querySelectorAll("button")].find(
        (entry) => entry.textContent === "Restore backup",
    );
    expect(button?.disabled).toBe(true);
    expect(container.textContent).toContain(
        "could not confirm recovery progress",
    );
    await click("Restore backup");
    expect(begin).toHaveBeenCalledTimes(1);
    await click("Check progress");
    expect(button?.disabled).toBe(false);
});

it("retains the recovery draft and allows a retry if recipient issuance fails", async () => {
    let attempts = 0;
    const { inputs, submitted } = mockRecoveryFetch(
        async (url) => {
            if (url === "/_core/setup/status") return response(open);
            if (url.endsWith("/begin"))
                return response(
                    { id, source: "pro", phase: "downloading" },
                    202,
                );
            return response({ operation: null });
        },
        () =>
            ++attempts === 1
                ? response({ code: "unavailable" }, 503)
                : undefined,
    );
    await render(<RestoreProStep />);
    const product = fileInput("Stash Pro product key");
    product.value = "abcdefghijklmnopqrstuvwxy";
    await click("Restore backup");
    await vi.waitFor(() => {
        expect(container.textContent).toContain(
            "could not prepare a secure restore",
        );
    });
    expect(product.value).toBe("abcdefghijklmnopqrstuvwxy");
    expect(inputs).toHaveLength(0);
    await click("Restore backup", submitted);
    expect(attempts).toBe(2);
    expect(inputs).toHaveLength(1);
});

it("invalid key files never start recovery and unavailable services retain the honest fallback", async () => {
    const begin = vi.fn();
    let available = true;
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
            if (url === "/_core/setup/status")
                return response({ ...open, recoveryAvailable: available });
            if (url.endsWith("/begin")) begin();
            return response({ operation: null });
        }),
    );
    await render();
    choose("Stash backup", new File(["data"], "backup.stashbackup"));
    const bad = new File(["secret"], "bad.json");
    Object.defineProperty(bad, "text", { value: async () => "secret" });
    choose("Recovery key file", bad);
    await click("Restore backup");
    expect(begin).not.toHaveBeenCalled();
    expect(container.textContent).toContain(
        "Check the backup and recovery key",
    );
    await act(async () => root?.unmount());
    root = undefined;
    container.remove();
    available = false;
    await render();
    expect(container.textContent).toContain(
        "not available on this instance yet",
    );
    expect(container.querySelector('input[type="file"]')).toBeNull();
});

it("lost operation access retains the known in-progress state instead of offering another restore", async () => {
    let operation: object | null = { id, source: "pro", phase: "restoring" };
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
            url === "/_core/setup/status"
                ? response(open)
                : response({ operation }),
        ),
    );
    await render(<RestoreProStep />);
    operation = null;
    await click("Check progress");
    expect(container.textContent).toContain(
        "This browser cannot access that recovery",
    );
    expect(container.textContent).toContain("Restoring your accounts");
    expect(
        [...container.querySelectorAll("button")].some(
            (button) => button.textContent === "Restore backup",
        ),
    ).toBe(false);
});

it("cancel aborts an in-flight browser upload and displays only the confirmed service outcome", async () => {
    let aborted = false;
    let operation: object | null = null;
    const { submitted } = mockRecoveryFetch(async (url, init) => {
        if (url === "/_core/setup/status") return response(open);
        if (url.endsWith("/begin")) {
            operation = {
                id,
                source: "upload",
                phase: "awaiting_upload",
                totalBytes: 4,
            };
            return response(operation, 202);
        }
        if (url.endsWith("/upload"))
            return new Promise<Response>((_resolve, reject) =>
                init?.signal?.addEventListener(
                    "abort",
                    () => {
                        aborted = true;
                        reject(new DOMException("Aborted", "AbortError"));
                    },
                    { once: true },
                ),
            );
        if (url.endsWith("/cancel")) {
            operation = { id, source: "upload", phase: "cancelled" };
            return response(operation);
        }
        return response({ operation });
    });
    await render();
    choose("Stash backup", new File(["data"], "backup.stashbackup"));
    await click("Restore backup", submitted);
    await click("Cancel recovery");
    expect(aborted).toBe(true);
    expect(container.textContent).toContain("Recovery was cancelled");
    expect(container.textContent).not.toContain("could not confirm");
});

it("releases the upload controls after a rejected cancellation", async () => {
    const pending = deferred<Response>();
    const operation = {
        id,
        source: "upload",
        phase: "awaiting_upload",
        totalBytes: 4,
    };
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
            if (url === "/_core/setup/status") return response(open);
            if (url.endsWith("/cancel")) return pending.promise;
            return response({ operation });
        }),
    );
    await render();
    const upload = [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "Upload backup",
    );

    await click("Cancel recovery");
    expect(upload?.disabled).toBe(true);
    await act(async () =>
        pending.resolve(response({ code: "unavailable" }, 503)),
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "could not confirm",
    );
    expect(upload?.disabled).toBe(false);
});

it("a new attempt after a terminal failure restarts automatic polling", async () => {
    let operation: object = {
        id,
        source: "upload",
        phase: "failed",
        errorCode: "wrong_key",
    };
    const nextId = "12f0cbb3-8acd-472d-950f-a98272aa1575";
    const { submitted } = mockRecoveryFetch(async (url) => {
        if (url === "/_core/setup/status") return response(open);
        if (url.endsWith("/begin")) {
            operation = {
                id: nextId,
                source: "upload",
                phase: "awaiting_upload",
                totalBytes: 4,
            };
            return response(operation, 202);
        }
        if (url.endsWith("/upload")) {
            operation = {
                id: nextId,
                source: "upload",
                phase: "completed",
            };
            return response(
                {
                    id: nextId,
                    source: "upload",
                    phase: "validating",
                    totalBytes: 4,
                },
                202,
            );
        }
        return response({ operation });
    });
    await render();
    choose("Stash backup", new File(["data"], "backup.stashbackup"));
    await click("Restore backup", submitted);
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2100));
    });
    expect(container.textContent).toContain("Your Stash is restored");
});

it("polling and manual checks share one pending status read and one subsequent polling loop", async () => {
    const operation = { id, source: "pro", phase: "restoring" };
    const pending = deferred<Response>();
    let reads = 0;
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
            if (url === "/_core/setup/status") return response(open);
            reads++;
            if (reads === 2) return pending.promise;
            return response({ operation });
        }),
    );
    vi.useFakeTimers();
    await render(<RestoreProStep />);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(reads).toBe(2);
    await click("Check progress");
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(reads).toBe(2);
    await act(async () => pending.resolve(response({ operation })));
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(reads).toBe(3);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(reads).toBe(4);
});

it.each(["phase", "error"])(
    "a delayed pre-upload %s cannot overwrite confirmed validation progress",
    async (outcome) => {
        const pendingUpload = deferred<Response>();
        const pendingStatus = deferred<Response>();
        let reads = 0;
        const { submitted } = mockRecoveryFetch(async (url) => {
            if (url === "/_core/setup/status") return response(open);
            if (url.endsWith("/begin"))
                return response(
                    {
                        id,
                        source: "upload",
                        phase: "awaiting_upload",
                        totalBytes: 4,
                    },
                    202,
                );
            if (url.endsWith("/upload")) return pendingUpload.promise;
            reads++;
            if (reads === 1) return response({ operation: null });
            if (reads === 2) return pendingStatus.promise;
            return response({
                operation: { id, source: "upload", phase: "restoring" },
            });
        });
        await render();
        vi.useFakeTimers();
        choose("Stash backup", new File(["data"], "backup.stashbackup"));
        await click("Restore backup", submitted);
        await act(async () => vi.advanceTimersByTimeAsync(2000));
        expect(reads).toBe(2);
        await act(async () =>
            pendingUpload.resolve(
                response({ id, source: "upload", phase: "validating" }, 202),
            ),
        );
        await act(async () =>
            pendingStatus.resolve(
                outcome === "error"
                    ? response({ code: "unavailable" }, 503)
                    : response({
                          operation: {
                              id,
                              source: "upload",
                              phase: "awaiting_upload",
                              totalBytes: 4,
                          },
                      }),
            ),
        );
        expect(container.textContent).toContain(
            "Checking the backup and recovery key",
        );
        expect(container.textContent).not.toContain(
            "Choose your backup to finish uploading",
        );
        expect(container.querySelector('[role="alert"]')).toBeNull();
        await act(async () => vi.advanceTimersByTimeAsync(2000));
        expect(container.textContent).toContain("Restoring your accounts");
    },
);

it("retains the selected archive and key while a manual status check is pending", async () => {
    const pending = deferred<Response>();
    let reads = 0;
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
            if (url === "/_core/setup/status") return response(open);
            if (++reads === 2) return pending.promise;
            return response({ operation: null });
        }),
    );
    await render();
    const archive = new File(["data"], "backup.stashbackup");
    const key = keyFile();
    choose("Stash backup", archive);
    choose("Recovery key file", key);

    await click("Check progress");
    expect(container.textContent).toContain("Checking recovery progress.");
    await act(async () => pending.resolve(response({ operation: null })));
    expect(fileInput("Stash backup").files?.[0]).toBe(archive);
    expect(fileInput("Recovery key file").files?.[0]).toBe(key);
});

it("aborts an outstanding poll on unmount and leaves no scheduled reads", async () => {
    const pending = deferred<Response>();
    const operation = { id, source: "pro", phase: "restoring" };
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
            if (url === "/_core/setup/status") return response(open);
            if (init?.signal) signals.push(init.signal);
            if (signals.length === 2) return pending.promise;
            return response({ operation });
        }),
    );
    vi.useFakeTimers();
    await render(<RestoreProStep />);
    await act(async () => vi.advanceTimersByTimeAsync(2000));

    expect(signals).toHaveLength(2);
    await act(async () => root?.unmount());
    root = undefined;
    expect(signals[1]?.aborted).toBe(true);
    await act(async () => pending.resolve(response({ operation })));
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(signals).toHaveLength(2);
});

it("setup access refresh reports safe failures and a successful retry retains the draft", async () => {
    let setupReads = 0;
    const { submitted } = mockRecoveryFetch(async (url) => {
        if (url === "/_core/setup/status") {
            setupReads++;
            return setupReads === 2
                ? response(
                      {
                          code: "unavailable",
                          error: "private server diagnostic",
                      },
                      503,
                  )
                : response(open);
        }
        if (url.endsWith("/begin"))
            return response({ code: "csrf_invalid" }, 403);
        return response({ operation: null });
    });
    await render(<RestoreProStep />);
    const product = fileInput("Stash Pro product key");
    product.value = "abcdefghijklmnopqrstuvwxy";
    await click("Restore backup", submitted);
    await click("Refresh setup access");
    expect(container.textContent).toContain("Setup is temporarily unavailable");
    expect(container.textContent).not.toContain("private server diagnostic");
    expect(product.value).toBe("abcdefghijklmnopqrstuvwxy");
    await click("Refresh setup access");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(fileInput("Stash Pro product key").value).toBe(
        "abcdefghijklmnopqrstuvwxy",
    );
});
