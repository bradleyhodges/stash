import { randomUUID, webcrypto } from "node:crypto";

import {
    createCredentialRecipient,
    createRecoveryKeySender,
    credentialEnvelope,
    recoveryKeyExportRequest,
} from "@repo/shared/recovery-key-transport.ts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ComponentProps, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InstanceBrand } from "@/app/components/layout/instance-brand";
import { BackupsPanel } from "@/app/components/settings/application/backups";
import { ProPanel } from "@/app/components/settings/application/pro";
import { instanceEntitlementsQueryKey } from "@/lib/instance-services/entitlements";

// Vite loads SVGs as URLs; Next supplies their intrinsic dimensions at build time.
vi.mock("next/image", () => ({
    default: (props: ComponentProps<"img">) => createElement("img", props),
}));

vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "service-csrf" }),
}));
vi.mock("@repo/design-system/components/time", () => ({
    Timestamp: ({
        value,
        children,
    }: {
        value: string;
        children?: ReactNode;
    }) => <time dateTime={value}>{children ?? value}</time>,
    useTimeZone: () => ({ accountZone: "UTC", viewerZone: "UTC" }),
}));
const date = "2026-10-28T10:00:00Z";
const PRODUCT_KEY = "ABCDEFGHIJKLMNOPQRSTUVWXY";
const FORMATTED_PRODUCT_KEY = "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY";

const pro = {
    state: "active",
    instanceId: "instance_1234567890",
    features: ["market_data", "remote_backups", "uptime_monitoring"],
    subscriptionStatus: "active",
    lastConfirmedAt: date,
    lastCheckedAt: date,
    retryAt: null,
    issue: null,
};
const REVOKED_PRO_STATUS = {
    ...pro,
    state: "issue",
    issue: { code: "license_revoked", retryable: false, since: date },
};
const settings = {
    version: 1,
    revision: 1,
    encryption: true,
    remote: false,
    environmentKeys: [],
    recoveryKeyId: null,
};
const backups = { settings, backups: [] };
const job = {
    id: "backups",
    label: "Backups",
    description: "Create a backup.",
    enabled: false,
    schedule: "0 3 * * *",
    timezone: "UTC",
    version: 1,
    next_run_at: date,
    updated_at: date,
    timeoutMs: 1_800_000,
};
const jobs = { schedules: [job], runs: [], nextCursor: null };
const response = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json" },
    });

/** Seal fixture keys with the same wire protocol as Core. */
const recoveryKeyResponse = async (
    options?: RequestInit,
    id = "a".repeat(64),
) => {
    const { publicKey } = recoveryKeyExportRequest.parse(
        JSON.parse(String(options?.body)),
    );
    const seal = await createRecoveryKeySender(publicKey);
    return response(
        await seal({ version: 1, id, key: "b".repeat(64), createdAt: date }),
    );
};

let client: QueryClient;
let root: Root | undefined;
let container: HTMLDivElement;
beforeEach(() => vi.stubGlobal("crypto", webcrypto));
afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    client?.clear();
    container?.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
});
async function render(node: ReactNode) {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root?.render(
            <QueryClientProvider client={client}>{node}</QueryClientProvider>,
        ),
    );
}
async function remount(node: ReactNode) {
    await act(async () => root?.unmount());
    root = createRoot(container);
    await act(async () =>
        root?.render(
            <QueryClientProvider client={client}>{node}</QueryClientProvider>,
        ),
    );
}
function button(label: string) {
    const found = [...document.querySelectorAll("button")].find(
        (node) => node.textContent?.trim() === label,
    );
    if (!found) throw new Error(`Missing button ${label}`);

    return found;
}
async function click(label: string) {
    await act(async () => button(label).click());
}

/** Open actual sealed activation requests and let the fixture choose the service outcome. */
const mockProActivation = (
    fetcher: (url: string, options?: RequestInit) => Promise<Response>,
) => {
    const inputs: unknown[] = [];
    let receiver:
        | Awaited<ReturnType<typeof createCredentialRecipient>>
        | undefined;
    vi.stubGlobal("fetch", async (url: string, options?: RequestInit) => {
        if (url.endsWith("/activate/recipient")) {
            receiver = await createCredentialRecipient(
                "pro-activation",
                randomUUID(),
            );
            return response(receiver.recipient);
        }
        if (url.endsWith("/activate")) {
            if (!receiver) throw new Error("Activation recipient not issued");
            const envelope = credentialEnvelope.parse(
                JSON.parse(String(options?.body)),
            );
            expect(envelope.recipientId).toBe(receiver.recipient.recipientId);
            inputs.push(await receiver.open(envelope));
            receiver = undefined;
        }
        return fetcher(url, options);
    });
    return {
        inputs,
        click: async (label: string) => {
            const count = inputs.length + 1;
            await act(async () => {
                button(label).click();
                await vi.waitFor(() => expect(inputs).toHaveLength(count));
            });
        },
    };
};
async function visible(text: string) {
    await act(async () => {
        await vi.waitFor(() =>
            expect(document.body.textContent).toContain(text),
        );
    });
}
async function input(name: string, value: string) {
    const node = document.querySelector<HTMLInputElement>(
        `input[name="${name}"]`,
    );
    expect(node).toBeTruthy();
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(node, value);
        node?.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
function checkbox(label: string) {
    const element = [...document.querySelectorAll("label")].find((node) =>
        node.textContent?.startsWith(label),
    );
    const control =
        element?.querySelector<HTMLButtonElement>('[role="checkbox"]');
    if (!control) throw new Error(`Missing checkbox ${label}`);

    return control;
}
function cached() {
    return JSON.stringify({
        queries: client
            .getQueryCache()
            .getAll()
            .map((query) => query.state),
        mutations: client
            .getMutationCache()
            .getAll()
            .map((mutation) => mutation.state),
    });
}

it.each([
    {
        from: "an unconfigured instance",
        initial: {
            ...pro,
            state: "unconfigured",
            instanceId: null,
            features: [],
            subscriptionStatus: null,
            lastConfirmedAt: null,
            lastCheckedAt: null,
        },
    },
    {
        from: "an unverified saved identity",
        initial: {
            ...REVOKED_PRO_STATUS,
            features: [],
            issue: {
                code: "invalid_credentials",
                retryable: false,
                since: date,
            },
        },
    },
])(
    "activates $from and refreshes member branding without caching admin fields",
    async ({ initial }) => {
        let activated = false;
        const request = vi.fn(async (url: string, options?: RequestInit) => {
            if (options?.method === "POST") {
                activated = true;
                return response(pro);
            }
            if (url === "/_core/pro/entitlements")
                return response({
                    confirmed: activated,
                    features: activated ? pro.features : [],
                });
            return response(initial);
        });
        const activation = mockProActivation(request);
        await render(
            <>
                <InstanceBrand />
                <ProPanel />
            </>,
        );
        await visible("Enter product key");
        expect(container.querySelector('img[alt="Pro"]')).toBeNull();
        await click("Enter product key");
        await input("productKey", FORMATTED_PRODUCT_KEY);
        await activation.click("Activate Stash Pro");
        await act(async () =>
            vi.waitFor(() =>
                expect(
                    container.querySelector('img[alt="Pro"]'),
                ).not.toBeNull(),
            ),
        );
        expect(client.getQueryData(instanceEntitlementsQueryKey)).toEqual({
            confirmed: true,
            features: pro.features,
        });
        expect(
            request.mock.calls.filter(
                ([url]) => url === "/_core/pro/entitlements",
            ),
        ).toHaveLength(2);
    },
);

it("shows a fixed Pro TLS message while retaining confirmed features", async () => {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
            response({
                ...pro,
                state: "issue",
                issue: { code: "pro_tls_failed", retryable: true, since: date },
            }),
        ),
    );
    await render(<ProPanel />);
    await visible("Your last confirmed local features remain available.");
    expect(container.textContent).toContain(
        "Stash could not connect securely to Pro. Check this server's trusted certificates and TLS proxy settings.",
    );
});

it("checks the installed licence on demand and displays the new result", async () => {
    const checkedAt = "2026-10-28T18:00:00.000Z";
    vi.stubEnv("TZ", "Australia/Perth");
    vi.setSystemTime(new Date(checkedAt));
    const request = vi.fn(async (_url: string, options?: RequestInit) =>
        response(
            options?.method === "POST"
                ? { ...pro, lastCheckedAt: checkedAt }
                : pro,
        ),
    );
    vi.stubGlobal("fetch", request);
    await render(<ProPanel />);
    await visible("This instance is connected to Stash Pro.");

    // A manual check must issue a protected request even when the saved status is recent
    await click("Check now");
    expect(request.mock.calls).toContainEqual([
        "/_core/admin/pro/check",
        expect.objectContaining({
            method: "POST",
            headers: expect.objectContaining({
                "x-portal-csrf-token": "service-csrf",
            }),
        }),
    ]);
    await visible("a few seconds ago");
    expect(
        container.querySelector(`time[datetime="${checkedAt}"]`),
    ).not.toBeNull();
    expect(client.getQueryData(instanceEntitlementsQueryKey)).toEqual({
        confirmed: true,
        features: pro.features,
    });
});

it("keeps confirmed Pro features during a licensing issue and requires an explicit pending replacement", async () => {
    const request = vi.fn(async (_url: string, options?: RequestInit) => {
        if (options?.method === "POST")
            return response(
                {
                    error: "private provider payload",
                    code: "activation_pending",
                },
                409,
            );

        return response(REVOKED_PRO_STATUS);
    });
    const activation = mockProActivation(request);
    await render(<ProPanel />);
    await visible("Needs attention");
    await click("Enter product key");
    await input("productKey", PRODUCT_KEY);
    await activation.click("Activate Stash Pro");
    await visible(
        "Your confirmed features remain available until the replacement is confirmed.",
    );
    expect(document.body.textContent).not.toContain("private provider payload");
    expect(
        request.mock.calls.filter(([, options]) => options?.method === "POST"),
    ).toHaveLength(1);
    request.mockImplementation(async () => response(pro));
    await activation.click("Replace pending activation");
    await visible("Stash Pro activation confirmed.");
    const calls = request.mock.calls.filter(
        ([, options]) => options?.method === "POST",
    );
    expect(activation.inputs).toEqual([
        { productKey: PRODUCT_KEY },
        { productKey: PRODUCT_KEY, replacePending: true },
    ]);
    expect(
        calls.every(
            ([, options]) => !String(options?.body).includes(PRODUCT_KEY),
        ),
    ).toBe(true);
    expect(calls[1][1]?.headers).toMatchObject({
        "x-portal-csrf-token": "service-csrf",
    });
    expect(document.querySelector('input[name="productKey"]')).toBeNull();
    expect(cached()).not.toContain(PRODUCT_KEY);
});

it("retains a masked activation draft after CSRF failure and removes it when access is revoked", async () => {
    let revoked = false;
    const request = vi.fn(async (_url: string, options?: RequestInit) =>
        options?.method === "POST"
            ? response(
                  {
                      error: "raw key",
                      ...(revoked ? {} : { code: "csrf_invalid" }),
                  },
                  403,
              )
            : response(REVOKED_PRO_STATUS),
    );
    const activation = mockProActivation(request);
    await render(<ProPanel />);
    await visible("Needs attention");
    await click("Enter product key");
    await input("productKey", PRODUCT_KEY);
    await activation.click("Activate Stash Pro");
    await visible("security token");
    expect(
        document.querySelector<HTMLInputElement>('input[name="productKey"]')
            ?.type,
    ).toBe("password");
    expect(
        document.querySelector<HTMLInputElement>('input[name="productKey"]')
            ?.value,
    ).toBe(PRODUCT_KEY);
    expect(cached()).not.toContain(PRODUCT_KEY);
    revoked = true;
    await activation.click("Activate Stash Pro");
    expect(container.textContent).toContain(
        "administrator access is no longer available",
    );
    expect(document.querySelector('input[name="productKey"]')).toBeNull();
    expect(client.getQueryData(["instance-services", "pro"])).toBeUndefined();
});

it("shows Pro status without a product key input on remote HTTP", async () => {
    vi.stubGlobal("location", new URL("http://stash.example.test"));
    const request = vi.fn(async (_url: string) => response(REVOKED_PRO_STATUS));
    vi.stubGlobal("fetch", request);
    await render(<ProPanel />);
    await visible(
        "Open Stash over HTTPS or on localhost to activate Stash Pro",
    );

    expect(container.textContent).toContain("Needs attention");
    expect(container.querySelector('input[name="productKey"]')).toBeNull();
    expect(request.mock.calls.map(([url]) => url)).toEqual([
        "/_core/admin/pro",
    ]);
});

it("explains how to download a recovery key when Stash is open over remote HTTP", async () => {
    vi.stubGlobal("location", new URL("http://stash.example.test"));
    const request = vi.fn(async (url: string) =>
        response(
            url.endsWith("/pro")
                ? pro
                : url.includes("/jobs?")
                  ? jobs
                  : backups,
        ),
    );
    vi.stubGlobal("fetch", request);
    await render(<BackupsPanel />);
    await visible("Generate and download recovery key");

    await click("Generate and download recovery key");

    await visible("Open Stash over HTTPS or on localhost");
    expect(
        request.mock.calls.some(([url]) => url.endsWith("/recovery-key")),
    ).toBe(false);
});

it("downloads the recovery key without caching secret material before queuing an encrypted backup", async () => {
    let keyReady = false;
    const create = vi.fn((_blob: Blob) => "blob:recovery");
    const revoke = vi.fn();
    vi.stubGlobal(
        "URL",
        class extends URL {
            static createObjectURL = create;
            static revokeObjectURL = revoke;
        },
    );
    const download = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => undefined);
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (url.endsWith("/recovery-key")) {
            keyReady = true;

            return recoveryKeyResponse(options);
        }
        if (url.endsWith("/commands"))
            return response({ runId: "01JAAAAAAAAAAAAAAAAAAAAAAA" }, 202);
        if (url.includes("/jobs?")) return response(jobs);
        if (url.endsWith("/pro")) return response(pro);

        return response({
            ...backups,
            settings: {
                ...settings,
                recoveryKeyId: keyReady ? "a".repeat(64) : null,
            },
        });
    });
    vi.stubGlobal("fetch", request);
    await render(<BackupsPanel />);
    await visible("Create backup");
    expect(button("Create backup").disabled).toBe(true);
    await click("Edit backup schedule");
    expect(
        checkbox("Scheduled runs enabled").getAttribute("aria-disabled"),
    ).toBe("true");
    await click("Cancel");
    await click("Generate and download recovery key");
    await visible("Recovery key download started");
    expect(download).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledOnce();
    const saved = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(create.mock.calls[0][0]);
    });
    expect(JSON.parse(saved)).toEqual({
        version: 1,
        id: "a".repeat(64),
        key: "b".repeat(64),
        createdAt: date,
    });
    expect(cached()).not.toContain("b".repeat(64));
    expect(document.body.textContent).not.toContain("b".repeat(64));
    expect(button("Create backup").disabled).toBe(false);
    await click("Create backup");
    const call = request.mock.calls.find(([url]) => url.endsWith("/commands"));
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
        action: "run",
        jobId: "backups",
    });
    expect(call?.[1]?.headers).toMatchObject({
        "x-portal-csrf-token": "service-csrf",
    });
    await act(async () => root?.unmount());
    root = undefined;
    expect(revoke).toHaveBeenCalledWith("blob:recovery");
    expect(
        client.getQueryData(["application-jobs", null, "backups"]),
    ).toBeUndefined();
});

it("preserves backup drafts on revision conflict and honors environment overrides and confirmed remote features", async () => {
    let revision = 1;
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (options?.method === "PATCH") {
            revision = 2;

            return response({ code: "settings_conflict" }, 409);
        }
        if (url.endsWith("/pro"))
            return response({
                ...pro,
                state: "issue",
                issue: {
                    code: "license_revoked",
                    retryable: false,
                    since: date,
                },
            });
        if (url.includes("/jobs?")) return response(jobs);

        return response({
            ...backups,
            settings: {
                ...settings,
                revision,
                environmentKeys: ["encryption"],
            },
        });
    });
    vi.stubGlobal("fetch", request);
    await render(<BackupsPanel />);
    await visible("Encrypt backups");
    expect(checkbox("Encrypt backups").getAttribute("aria-disabled")).toBe(
        "true",
    );
    expect(checkbox("Remote backups").getAttribute("aria-disabled")).not.toBe(
        "true",
    );
    await act(async () => checkbox("Remote backups").click());
    await click("Save backup settings");
    expect(button("Save backup settings").disabled).toBe(true);
    await click("Reload and keep draft");
    expect(checkbox("Remote backups").getAttribute("aria-checked")).toBe(
        "true",
    );
    expect(button("Save backup settings").disabled).toBe(false);
    const call = request.mock.calls.find(
        ([, options]) => options?.method === "PATCH",
    );
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
        revision: 1,
        changes: { remote: true },
    });
});

it("shows paused uploads and only allows remote settings with encryption", async () => {
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (options?.method === "PATCH")
            return response({
                ...settings,
                revision: 2,
                encryption: false,
            });
        if (url.endsWith("/pro")) return response(pro);
        if (url.includes("/jobs?")) return response(jobs);

        return response({
            ...backups,
            settings: { ...settings, remote: true, encryption: false },
        });
    });
    vi.stubGlobal("fetch", request);
    await render(<BackupsPanel />);
    await visible("Remote uploads are paused");
    expect(container.textContent).toContain(
        "original application encryption key",
    );
    expect(button("Create backup").disabled).toBe(false);
    await act(async () => checkbox("Remote backups").click());
    await click("Save backup settings");

    const patch = request.mock.calls.find(
        ([, options]) => options?.method === "PATCH",
    );
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({
        revision: 1,
        changes: { remote: false },
    });
    expect(checkbox("Remote backups").getAttribute("aria-disabled")).toBe(
        "true",
    );
    await act(async () => checkbox("Encrypt backups").click());
    expect(checkbox("Remote backups").getAttribute("aria-disabled")).not.toBe(
        "true",
    );
    await act(async () => checkbox("Remote backups").click());
    expect(button("Save backup settings").disabled).toBe(false);
    await act(async () => checkbox("Encrypt backups").click());
    expect(button("Save backup settings").disabled).toBe(true);
});

it("keeps archive downloads available when the saved recovery key is unreadable", async () => {
    const id = "1793181600001-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const record = {
        version: 1,
        id,
        createdAt: date,
        sequence: 1,
        size: 4096,
        sha512: "c".repeat(128),
        encryption: "ml-kem-1024-chacha20-poly1305",
        recoveryKeyId: "a".repeat(64),
        appVersion: "1.0.0",
        sourceCommit: null,
        postgresVersion: "18",
    };
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
            response(
                url.endsWith("/pro")
                    ? pro
                    : url.includes("/jobs?")
                      ? jobs
                      : {
                            settings: {
                                ...settings,
                                recoveryKeyUnavailable: true,
                            },
                            backups: [record],
                        },
            ),
        ),
    );

    await render(<BackupsPanel />);
    await visible("The saved recovery key could not be read.");
    expect(container.querySelector("[role=alert]")?.textContent).toContain(
        "restore them with the matching recovery key",
    );
    expect(container.querySelector("a[download]")?.getAttribute("href")).toBe(
        `/_core/admin/backups/${id}/download`,
    );
    expect(button("Create backup").disabled).toBe(true);
    expect(container.textContent).not.toContain(
        "Generate and download recovery key",
    );
    expect(container.textContent).not.toContain(
        "Download or confirm your recovery key",
    );
});

it("blocks unconfirmed remote features and shows retained archive downloads and partial outcomes honestly", async () => {
    const id = "1793181600000-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const record = {
        version: 1,
        id,
        createdAt: date,
        sequence: 1,
        size: 4096,
        sha256: "c".repeat(64),
        encryption: "aes-256-gcm",
        recoveryKeyId: "a".repeat(64),
        appVersion: "1.0.0",
        sourceCommit: null,
        postgresVersion: "17",
    };
    const partial = {
        id: "01JAAAAAAAAAAAAAAAAAAAAAAA",
        job_id: "backups",
        trigger: "manual",
        status: "partial",
        requested_at: date,
        started_at: date,
        finished_at: date,
        scheduled_for: null,
        counts: { succeeded: 1, failed: 1 },
        error_code: "provider_unavailable",
        cancel_requested_at: null,
    };
    const { sha256: _legacyChecksum, ...fields } = record;
    const modern = {
        ...fields,
        id: "1793181600001-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
        sequence: 2,
        sha512: "c".repeat(128),
        encryption: "ml-kem-1024-chacha20-poly1305",
    };
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
            response(
                url.endsWith("/pro")
                    ? {
                          ...pro,
                          state: "unconfigured",
                          features: [],
                          lastConfirmedAt: null,
                      }
                    : url.includes("/jobs?")
                      ? {
                            ...jobs,
                            runs: [
                                partial,
                                {
                                    ...partial,
                                    id: "01JBBBBBBBBBBBBBBBBBBBBBBB",
                                    error_code: "remote_archive_too_large",
                                },
                                {
                                    ...partial,
                                    id: "01JCCCCCCCCCCCCCCCCCCCCCCC",
                                    error_code: "remote_encryption_required",
                                },
                                {
                                    ...partial,
                                    id: "01JDDDDDDDDDDDDDDDDDDDDDDD",
                                    error_code: "pro_tls_failed",
                                },
                            ],
                        }
                      : {
                            settings: {
                                ...settings,
                                recoveryKeyId: "a".repeat(64),
                            },
                            backups: [record, modern],
                        },
            ),
        ),
    );
    await render(<BackupsPanel />);
    await visible("Partially completed");
    expect(checkbox("Remote backups").getAttribute("aria-disabled")).toBe(
        "true",
    );
    const statuses = container.querySelectorAll<HTMLButtonElement>(
        '[data-slot="status-cell"] button',
    );
    const outcomes = [
        "The provider was unavailable",
        "The archive exceeds the Stash Pro storage limit. The local backup was saved.",
        "The local backup was saved. Enable backup encryption to resume Stash Pro uploads.",
        "The local backup was saved. Check this server's trusted certificates and TLS proxy settings before retrying the Pro upload.",
    ];
    expect(statuses).toHaveLength(outcomes.length);

    // Open each status tooltip with keyboard focus to verify its public message
    for (const [index, status] of [...statuses].entries()) {
        await act(async () => status.focus());
        await visible(outcomes[index]);
    }

    const archiveLinks = [...container.querySelectorAll("a[download]")];
    expect(archiveLinks.map((link) => link.getAttribute("href"))).toEqual([
        `/_core/admin/backups/${id}/download`,
        `/_core/admin/backups/${modern.id}/download`,
    ]);
    expect(container.textContent).toContain("Encrypted");
    expect(container.textContent).toContain("Post-quantum encrypted");
});

it("recovers from an initial service error without displaying backend text", async () => {
    let fail = true;
    vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
            fail
                ? response({ error: "secret path /data/application" }, 503)
                : response(pro),
        ),
    );
    await render(<ProPanel />);
    await visible("Stash Pro could not be loaded");
    expect(container.textContent).not.toContain("/data/application");
    fail = false;
    await click("Try again");
    await visible("This instance is connected to Stash Pro.");
});

it("does not restore Pro data when a late activation response arrives after administrator revocation", async () => {
    let finish: ((response: Response) => void) | undefined;
    let denied = false;
    const activation = mockProActivation(async (_url, options) => {
        if (options?.method === "POST")
            return new Promise<Response>((resolve) => {
                finish = resolve;
            });

        return denied
            ? response({ code: "denied" }, 403)
            : response(REVOKED_PRO_STATUS);
    });
    await render(<ProPanel />);
    await visible("Needs attention");
    await click("Enter product key");
    await input("productKey", PRODUCT_KEY);
    await activation.click("Activate Stash Pro");
    denied = true;
    await act(async () => {
        await client.invalidateQueries({
            queryKey: ["instance-services", "pro"],
        });
    });
    await visible("administrator access is no longer available");
    await act(async () =>
        finish?.(
            response({
                ...pro,
                credential: "never-cache-this",
                productKey: PRODUCT_KEY,
            }),
        ),
    );
    expect(client.getQueryData(["instance-services", "pro"])).toBeUndefined();
    expect(cached()).not.toContain(PRODUCT_KEY);
    expect(container.querySelector('input[name="productKey"]')).toBeNull();
});

it("keeps the same backup command identifier after a lost response and strips unknown public DTO fields", async () => {
    const request = vi.fn(async (url: string, _options?: RequestInit) => {
        if (url.endsWith("/commands"))
            throw new TypeError("private transport error");
        if (url.endsWith("/pro"))
            return response({ ...pro, credential: "secret-credential" });
        if (url.includes("/jobs?")) return response(jobs);

        return response({
            settings: {
                ...settings,
                encryption: false,
                recoveryKeyId: "a".repeat(64),
                key: "hidden-key",
            },
            backups: [],
        });
    });
    vi.stubGlobal("fetch", request);
    await render(<BackupsPanel />);
    await visible("Create backup");
    await click("Create backup");
    await visible("could not be confirmed");
    expect(container.textContent).not.toContain("private transport error");
    expect(cached()).not.toContain("secret-credential");
    expect(cached()).not.toContain("hidden-key");
    await click("Retry backup request");
    const commands = request.mock.calls.filter(([url]) =>
        url.endsWith("/commands"),
    );
    expect(commands).toHaveLength(2);
    expect(commands[0][1]?.body).toBe(commands[1][1]?.body);
});

it.each(["url", "anchor"])(
    "keeps encrypted creation blocked after a failed %s download and tab remount",
    async (failure) => {
        let generated = false;
        const create = vi.fn(() => {
            if (failure === "url") throw new Error("private download failure");
            return "blob:recovery";
        });
        vi.stubGlobal(
            "URL",
            class extends URL {
                static createObjectURL = create;
                static revokeObjectURL() {}
            },
        );
        const download = vi
            .spyOn(HTMLAnchorElement.prototype, "click")
            .mockImplementation(() => {
                throw new Error("private download failure");
            });
        vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string, options?: RequestInit) => {
                if (url.endsWith("/recovery-key")) {
                    generated = true;

                    return recoveryKeyResponse(options);
                }
                if (url.endsWith("/pro")) return response(pro);
                if (url.includes("/jobs?")) return response(jobs);

                return response({
                    ...backups,
                    settings: {
                        ...settings,
                        recoveryKeyId: generated ? "a".repeat(64) : null,
                    },
                });
            }),
        );
        await render(<BackupsPanel />);
        await visible("Create backup");
        expect(container.textContent).not.toContain(
            "I have safely stored the current recovery key",
        );
        await act(async () => {
            button("Generate and download recovery key").click();
            await vi.waitFor(() =>
                expect(
                    failure === "url" ? create : download,
                ).toHaveBeenCalledOnce(),
            );
        });
        await visible("could not be downloaded");
        await act(async () => {
            await client.invalidateQueries({
                queryKey: ["instance-services", "backups"],
            });
        });
        await visible("Download recovery key");
        expect(button("Create backup").disabled).toBe(true);
        expect(container.textContent).not.toContain("private download failure");
        expect(cached()).not.toContain("b".repeat(64));
        await remount(<BackupsPanel />);
        await visible("Download recovery key");
        expect(button("Create backup").disabled).toBe(true);
        await click("Edit backup schedule");
        expect(
            checkbox("Scheduled runs enabled").getAttribute("aria-disabled"),
        ).toBe("true");
    },
);

it("lets administrators confirm a saved recovery key without downloading it again", async () => {
    let currentKeyId = "a".repeat(64);
    vi.stubGlobal(
        "URL",
        class extends URL {
            static createObjectURL() {
                return "blob:recovery";
            }
            static revokeObjectURL() {}
        },
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
        () => undefined,
    );
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (url.endsWith("/recovery-key"))
            return recoveryKeyResponse(options, currentKeyId);
        if (url.endsWith("/pro")) return response(pro);
        if (url.includes("/jobs?")) return response(jobs);

        return response({
            ...backups,
            settings: { ...settings, recoveryKeyId: currentKeyId },
        });
    });
    vi.stubGlobal("fetch", request);
    await render(<BackupsPanel />);
    await visible("Download recovery key");
    expect(button("Create backup").disabled).toBe(true);
    const confirmationLabel = "I have safely stored the current recovery key";
    await act(async () => checkbox(confirmationLabel).click());
    expect(checkbox(confirmationLabel).getAttribute("aria-checked")).toBe(
        "true",
    );
    expect(button("Create backup").disabled).toBe(false);
    expect(
        request.mock.calls.some(([url]) => url.endsWith("/recovery-key")),
    ).toBe(false);

    await act(async () => checkbox(confirmationLabel).click());
    expect(button("Create backup").disabled).toBe(true);
    await act(async () => checkbox(confirmationLabel).click());
    currentKeyId = "c".repeat(64);
    await click("Refresh backups");
    await act(async () => {
        await vi.waitFor(() =>
            expect(button("Create backup").disabled).toBe(true),
        );
    });
    expect(checkbox(confirmationLabel).getAttribute("aria-checked")).toBe(
        "false",
    );
    await click("Download recovery key");
    await visible("Recovery key download started");
    expect(button("Create backup").disabled).toBe(false);
    await remount(<BackupsPanel />);
    await visible("Download recovery key");
    expect(button("Create backup").disabled).toBe(true);
    expect(cached()).not.toContain("b".repeat(64));
});
