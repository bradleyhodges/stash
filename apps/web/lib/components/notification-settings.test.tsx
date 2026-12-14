import {
    type InstanceConfigState,
    publicInstanceConfig,
} from "@repo/database/instance-config/resolve";
import {
    type InstanceConfig,
    instanceConfigFields,
} from "@repo/database/instance-config/schema";
import { preferencesSchema, settingsSchema } from "@repo/notifications/schemas";
import type {
    AdminSettingsState,
    UserNotificationState,
} from "@repo/notifications/store";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { ApplicationPage } from "../../app/components/settings/application";
import { DigestPreview } from "../../app/components/settings/digest/preview";
import { NotificationsPage } from "../../app/components/settings/notifications";
import { SettingsRequestError } from "../notifications/settings-response";

const api = vi.hoisted(() => ({
    user: vi.fn(),
    admin: vi.fn(),
    mutate: vi.fn(),
    refetch: vi.fn(),
    currentPushHashes: vi.fn(),
    registerPush: vi.fn(),
    unsubscribeCurrentPush: vi.fn(),
    config: vi.fn(),
    configMutate: vi.fn(),
    configRefetch: vi.fn(),
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: {
        inter: { className: "font-inter" },
        figtree: { className: "font-figtree" },
    },
}));
vi.mock("@/lib/notifications/client", () => ({
    useNotificationSettings: api.user,
    useApplicationSettings: api.admin,
    useSettingsMutation: () => ({ mutateAsync: api.mutate, isPending: false }),
}));
vi.mock("@/lib/notifications/push", () => ({
    currentPushHashes: api.currentPushHashes,
    registerPush: api.registerPush,
    unsubscribeCurrentPush: api.unsubscribeCurrentPush,
}));
vi.mock("@/lib/instance-config/client", () => ({
    useInstanceVersion: () => ({
        data: { installedVersion: "1.0.0", status: "disabled" },
        isPending: false,
    }),
    useInstanceConfig: api.config,
    useInstanceConfigMutation: () => ({
        mutateAsync: api.configMutate,
        isPending: false,
        reset: vi.fn(),
    }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), promise: vi.fn() } }));

let root: Root;
let container: HTMLDivElement;
let user: UserNotificationState;
let admin: AdminSettingsState;
let config: InstanceConfigState;
let storedConfig: InstanceConfig;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    HTMLElement.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (media: string) => ({
            matches: false,
            media,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/");
    api.mutate.mockResolvedValue(undefined);
    api.currentPushHashes.mockResolvedValue([]);
    api.unsubscribeCurrentPush.mockResolvedValue(undefined);
    storedConfig = instanceConfigFields.parse({
        notify_email_resend_api_key: "saved-key",
        notify_sms_twilio_auth_token: "saved-token",
    });
    config = publicInstanceConfig(
        {
            version: 1,
            updated_at: "2026-10-01T00:00:00Z",
            values: storedConfig,
        },
        {},
    );
    api.config.mockImplementation(() => ({
        data: config,
        isPending: false,
        isFetching: false,
        refetch: api.configRefetch,
    }));
    api.configRefetch.mockImplementation(async () => ({ data: config }));
    api.configMutate.mockImplementation(async ({ values }) => {
        storedConfig = { ...storedConfig, ...values };
        const saved = publicInstanceConfig(
            {
                version: config.version + 1,
                updated_at: config.updatedAt,
                values: storedConfig,
            },
            {},
        );
        config = { ...saved, overrides: config.overrides };

        return config;
    });
    user = {
        version: 1,
        preferences: preferencesSchema.parse({}),
        discordConfigured: true,
        devices: [],
        history: [],
        role: "user",
        providers: { email: true, push: true, discord: true, sms: true },
        vapidPublicKey: "public-key",
        digestDay: 2,
        digestHour: 9,
        digestEnabled: true,
    };
    admin = {
        version: 1,
        settings: settingsSchema.parse({}),
        updatedAt: "2026-10-01T00:00:00Z",
        credentials: { resend: true, twilio: true, push: false },
        encryptionReady: true,
        users: [
            {
                id: "person",
                username: "person",
                name: "Person",
                email: "person@example.com",
                role: "user",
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
        userCount: 51,
        page: 1,
        history: [],
        audit: [],
        job: null,
    };
    api.user.mockImplementation(() => ({
        data: user,
        isPending: false,
        isError: false,
        refetch: api.refetch,
    }));
    api.admin.mockImplementation(() => ({
        data: admin,
        isPending: false,
        isError: false,
        refetch: api.refetch,
    }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

async function render(node: ReactNode) {
    await act(async () => root.render(node));
}
function button(name: string) {
    const element = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find(
        (item) =>
            item.textContent?.trim().startsWith(name) ||
            item.getAttribute("aria-label") === name,
    );
    if (!element) throw new Error(`Missing button: ${name}`);

    return element;
}
function field(label: string) {
    const element = [...document.querySelectorAll("label")].find(
        (item) =>
            [...item.childNodes]
                .filter((node) => node.nodeType === Node.TEXT_NODE)
                .map((node) => node.textContent)
                .join("")
                .trim() === label,
    );
    const input = element && document.getElementById(element.htmlFor);
    if (!input) throw new Error(`Missing field: ${label}`);

    return input as HTMLInputElement;
}
async function input(label: string, value: string) {
    await act(async () => {
        const element = field(label);
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(element, value);
        element.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function click(name: string) {
    await act(async () => button(name).click());
}
async function submit() {
    const form =
        document.querySelector('[role="dialog"] form') ??
        container.querySelector("form");
    if (!form) throw new Error("Missing settings form");
    await act(async () =>
        form.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
}
function checkbox(label: string) {
    const element = [...container.querySelectorAll("label")].find((item) =>
        item.textContent?.startsWith(label),
    );
    const checkbox = element?.querySelector<HTMLElement>('[role="checkbox"]');
    if (!checkbox) throw new Error(`Missing checkbox: ${label}`);

    return checkbox;
}
async function check(label: string) {
    await act(async () => checkbox(label).click());
}
function integrationSwitch(label: string) {
    const element = [
        ...document.querySelectorAll<HTMLElement>('[role="switch"]'),
    ].find((item) => item.getAttribute("aria-label") === label);
    if (!element) throw new Error(`Missing switch: ${label}`);

    return element;
}
async function choose(label: string, option: string) {
    await act(async () => field(label).click());
    const item = [
        ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((element) => element.textContent === option);
    if (!item) throw new Error(`Missing option: ${option}`);
    await act(async () => item.click());
}

describe("notification preferences", () => {
    it("restores a linked channel and updates the URL when selecting another channel", async () => {
        window.history.replaceState({}, "", "/settings/notifications#discord");
        await render(<NotificationsPage />);
        expect(button("Discord (0)").getAttribute("aria-selected")).toBe(
            "true",
        );
        await click("Email (0)");
        expect(window.location.pathname + window.location.hash).toBe(
            "/settings/notifications#email",
        );
    });
    it("retains saved webhook credentials when blank and sends explicit replacements and removals", async () => {
        await render(<NotificationsPage />);
        await submit();
        expect(api.mutate).toHaveBeenLastCalledWith({
            action: "preferences",
            version: 1,
            preferences: user.preferences,
        });
        await click("Discord (0)");
        await input(
            "Private channel webhook",
            "https://discord.com/api/webhooks/123456789012345/test_webhook_token_123456789012345",
        );
        await submit();
        expect(api.mutate.mock.lastCall?.[0].discordWebhook).toBe(
            "https://discord.com/api/webhooks/123456789012345/test_webhook_token_123456789012345",
        );
        await check("Remove saved webhook");
        await submit();
        expect(api.mutate.mock.lastCall?.[0].discordWebhook).toBe("");
        expect(container.textContent).toContain(
            "Notification preferences saved.",
        );
    });
    it("preserves unsaved drafts during history polling and resets them on a new saved version", async () => {
        await render(<NotificationsPage />);
        await click("Discord (0)");
        await input("Private channel webhook", "draft-webhook");
        await input("Delivery time zone", "Europe/London");
        user = {
            ...user,
            history: [
                {
                    id: "delivery",
                    channel: "email",
                    event: "test",
                    status: "pending",
                    error_code: null,
                    created_at: "2026-10-01T00:00:00Z",
                    completed_at: null,
                },
            ],
        };
        await render(<NotificationsPage />);
        expect(field("Private channel webhook").value).toBe("draft-webhook");
        expect(field("Delivery time zone").value).toBe("Europe/London");
        user = { ...user, version: 2 };
        await render(<NotificationsPage />);
        expect(field("Private channel webhook").value).toBe("");
        expect(field("Delivery time zone").value).toBe("Australia/Perth");
        expect(button("Discord (0)").getAttribute("aria-selected")).toBe(
            "true",
        );
    });
    it("keeps channel controls mounted and reveals a hidden channel before invalid-field focus", async () => {
        await render(<NotificationsPage />);
        const phone = field("Mobile number");
        expect(button("Email (0)").getAttribute("aria-selected")).toBe("true");
        await act(async () =>
            phone.dispatchEvent(new Event("invalid", { cancelable: true })),
        );
        expect(button("SMS (0)").getAttribute("aria-selected")).toBe("true");
        expect(window.location.hash).toBe("#sms");
        expect(field("Private channel webhook")).not.toBeNull();
    });
    it("validates alert preferences and exposes save failures without clearing the draft", async () => {
        await render(<NotificationsPage />);
        await input("Delivery time zone", "invalid-zone");
        await submit();
        expect(api.mutate).not.toHaveBeenCalled();
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("IANA time zone");
        await input("Delivery time zone", "Europe/London");
        api.mutate.mockRejectedValueOnce(
            new Error("Settings changed. Reload first."),
        );
        await submit();
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("Settings changed");
        expect(field("Delivery time zone").value).toBe("Europe/London");
    });
    it.each([true, false])(
        "only undoes newly created push subscriptions after save failure (created=%s)",
        async (created) => {
            const unsubscribe = vi.fn().mockResolvedValue(true);
            api.registerPush.mockResolvedValue({
                created,
                subscription: {
                    endpoint: "https://push.example.test/subscription",
                    toJSON: () => ({ keys: { auth: "auth", p256dh: "key" } }),
                    unsubscribe,
                },
            });
            api.mutate.mockRejectedValueOnce(
                new Error("Subscription could not be saved"),
            );
            await render(<NotificationsPage />);
            await click("Web push (0)");
            await click("Enable on this browser");
            expect(api.registerPush).toHaveBeenCalledWith("public-key");
            expect(api.mutate.mock.lastCall?.[0].action).toBe("subscribe");
            expect(unsubscribe).toHaveBeenCalledTimes(created ? 1 : 0);
            expect(
                container.querySelector('[role="alert"]')?.textContent,
            ).toContain("Subscription could not be saved");
            expect(button("Save preferences").disabled).toBe(false);
        },
    );
    it("removes the server record before cleaning up the current browser", async () => {
        api.currentPushHashes.mockResolvedValue([
            "current-device",
            "legacy-device",
        ]);
        user.devices = [
            {
                id: "device",
                label: "Registered browser",
                endpoint_hash: "legacy-device",
                created_at: "2026-10-01T00:00:00Z",
                last_used_at: null,
            },
        ];
        await render(<NotificationsPage />);
        await click("Web push (0)");
        expect(button("Update this browser")).toBeTruthy();
        expect(container.textContent).toContain("This browser");
        api.mutate.mockRejectedValueOnce(new Error("Could not remove device"));
        await click("Remove device");
        expect(api.unsubscribeCurrentPush).not.toHaveBeenCalled();

        api.unsubscribeCurrentPush.mockRejectedValueOnce(new Error("Offline"));
        await click("Remove device");
        expect(api.mutate).toHaveBeenLastCalledWith({
            action: "unsubscribe",
            id: "device",
        });
        expect(api.unsubscribeCurrentPush).toHaveBeenCalledOnce();
        expect(api.unsubscribeCurrentPush).toHaveBeenCalledWith(
            "legacy-device",
        );
        expect(container.textContent).toContain(
            "Stash removed this device, but could not unsubscribe this browser.",
        );
    });
    it("keeps loading and retry states under the static page heading", async () => {
        api.user.mockReturnValue({ isPending: true });
        await render(<NotificationsPage />);
        expect(container.querySelector("h1")?.textContent).toBe(
            "Notifications",
        );
        expect(
            container.querySelector('[role="status"]')?.textContent,
        ).toContain("Loading your notification settings");
        api.user.mockReturnValue({
            isPending: false,
            isError: true,
            error: new Error("Not available"),
            refetch: api.refetch,
        });
        await render(<NotificationsPage />);
        await click("Try again");
        expect(api.refetch).toHaveBeenCalledTimes(1);
    });
});

describe("application settings", () => {
    it("retains the heading without mounting administrative controls while configuration loads", async () => {
        api.config.mockReturnValue({ isPending: true });
        await render(<ApplicationPage />);

        expect(container.querySelector("h1")?.textContent).toBe(
            "Application settings",
        );
        expect(container.querySelector("[skullet-status]")?.textContent).toBe(
            "Loading application settings…",
        );
        expect(
            container.querySelector(
                '[inert][aria-hidden="true"] [skullet-block]',
            ),
        ).not.toBeNull();
        expect(container.querySelector("form")).toBeNull();
    });

    it("registers separate service tabs without rendering a legacy product-key field", async () => {
        await render(<ApplicationPage />);
        expect(button("Backups")).toBeTruthy();
        expect(button("Stash Pro")).toBeTruthy();
        expect(
            container.querySelector('input[name="stash_pro_product_key"]'),
        ).toBeNull();
        expect(container.querySelector('input[name="productKey"]')).toBeNull();
    });
    it("shows the default date and time formats and submits only changed formats", async () => {
        await render(<ApplicationPage />);
        expect(config.values.date_format).toBe("DD/MM/YYYY");
        expect(config.values.time_format).toBe("h:mm a");
        expect(field("Date format").textContent).toContain("DD/MM/YYYY");
        expect(field("Time format").textContent).toContain("12-hour");
        await choose("Date format", "MM/DD/YYYY");
        await choose("Time format", "24-hour");
        await submit();
        expect(api.configMutate).toHaveBeenLastCalledWith({
            version: 1,
            values: { date_format: "MM/DD/YYYY", time_format: "HH:mm" },
        });
    });
    it("keeps environment-managed date and time formats locked", async () => {
        config = {
            ...config,
            values: {
                ...config.values,
                date_format: "MM/DD/YYYY",
                time_format: "HH:mm",
            },
            overrides: {
                ...config.overrides,
                date_format: true,
                time_format: true,
            },
        };
        await render(<ApplicationPage />);
        expect(field("Date format").disabled).toBe(true);
        expect(field("Time format").disabled).toBe(true);
        expect(container.textContent).toContain("STASH_DATE_FORMAT");
        expect(container.textContent).toContain("STASH_TIME_FORMAT");
        await act(async () => field("Date format").click());
        expect(document.querySelector('[role="option"]')).toBeNull();
        expect(button("Save changes").disabled).toBe(true);
    });
    const integrations = [
        ["Enable CoinMarketCap", "is_coinmarketcap_api_enabled"],
        ["Enable Brandfetch", "is_brandfetch_api_enabled"],
        ["Enable GoldAPI", "is_goldapi_api_enabled"],
        ["Enable OpenAI", "is_openai_api_enabled"],
        ["Enable Stripe", "is_stripe_api_enabled"],
    ] as const;
    it("starts optional integrations off and exposes Redbark as required without a disable control", async () => {
        await render(<ApplicationPage />);
        await click("Integrations");
        for (const [label, key] of integrations) {
            expect(config.values[key]).toBe(false);
            expect(integrationSwitch(label).getAttribute("aria-checked")).toBe(
                "false",
            );
        }
        expect(config.values.is_redbark_api_enabled).toBe(true);
        expect(container.textContent).toContain("Required");
        expect(() => integrationSwitch("Enable Redbark")).toThrow(
            "Missing switch",
        );
        expect(
            container.querySelector('input[name="stash_api_key"]'),
        ).toBeNull();
        expect(
            container.querySelector('input[name="stash_pro_product_key"]'),
        ).toBeNull();
        expect(button("Stash Pro")).toBeTruthy();
    });
    it("submits explicit false flags when disabling services without replacing credentials", async () => {
        storedConfig = {
            ...storedConfig,
            ...Object.fromEntries(integrations.map(([, key]) => [key, true])),
        };
        config = {
            ...config,
            values: {
                ...config.values,
                ...Object.fromEntries(
                    integrations.map(([, key]) => [key, true]),
                ),
            },
        };
        await render(<ApplicationPage />);
        await click("Integrations");
        for (const [index, [label, key]] of integrations.entries()) {
            await act(async () => integrationSwitch(label).click());
            expect(api.configMutate).toHaveBeenNthCalledWith(index + 1, {
                version: index + 1,
                values: { [key]: false },
            });
        }
    });
    it("locks integration switches controlled by the environment", async () => {
        config = {
            ...config,
            values: { ...config.values, is_openai_api_enabled: true },
            overrides: { ...config.overrides, is_openai_api_enabled: true },
        };
        await render(<ApplicationPage />);
        await click("Integrations");
        expect(
            integrationSwitch("Enable OpenAI").getAttribute("aria-disabled"),
        ).toBe("true");
        expect(container.textContent).toContain("STASH_IS_OPENAI_API_ENABLED");
        await act(async () => integrationSwitch("Enable OpenAI").click());
        expect(
            integrationSwitch("Enable OpenAI").getAttribute("aria-checked"),
        ).toBe("true");
        expect(api.configMutate).not.toHaveBeenCalled();
    });
    it("keeps integration credentials private and saves only modal replacements or explicit removals", async () => {
        config = {
            ...config,
            secrets: {
                ...config.secrets,
                redbark_api_key: { configured: true, saved: true },
            },
        };
        await render(<ApplicationPage />);
        await click("Integrations");
        await click("Configure Redbark");
        expect(field("Redbark API key").value).toBe("");
        expect(field("Redbark API key").placeholder).toContain(
            "Leave blank to keep",
        );
        await submit();
        expect(api.configMutate).not.toHaveBeenCalled();
        await input("Redbark API key", "replacement-key");
        await submit();
        expect(api.configMutate).toHaveBeenLastCalledWith({
            version: 1,
            values: { redbark_api_key: "replacement-key" },
        });
        await vi.waitFor(() =>
            expect(document.querySelector('[role="dialog"]')).toBeNull(),
        );
        await click("Configure Redbark");
        expect(field("Redbark API key").value).toBe("");
        await click("Remove Redbark API key");
        await submit();
        expect(api.configMutate).toHaveBeenLastCalledWith({
            version: 2,
            values: { redbark_api_key: "" },
        });
    });
    it("discards modal credentials on cancel and returns focus to Configure", async () => {
        await render(<ApplicationPage />);
        await click("Integrations");
        const trigger = button("Configure OpenAI");
        await act(async () => {
            trigger.focus();
            trigger.click();
        });
        await input("OpenAI API key", "unsaved-private-key");
        await click("Cancel");
        await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
        await click("Configure OpenAI");
        expect(field("OpenAI API key").value).toBe("");
        expect(api.configMutate).not.toHaveBeenCalled();
    });
    it("preserves credential drafts after failure and retries after clearing the error", async () => {
        api.configMutate.mockRejectedValueOnce(
            new Error("Provider settings unavailable"),
        );
        await render(<ApplicationPage />);
        await click("Integrations");
        await click("Configure OpenAI");
        await input("OpenAI API key", "replacement-key");
        await submit();
        expect(
            document.querySelector('[role="dialog"] [role="alert"]')
                ?.textContent,
        ).toContain("unavailable");
        expect(field("OpenAI API key").value).toBe("replacement-key");
        await submit();
        expect(api.configMutate).toHaveBeenCalledTimes(2);
        await vi.waitFor(() =>
            expect(document.querySelector('[role="dialog"]')).toBeNull(),
        );
    });
    it("keeps a conflicting integration switch unchanged until settings reload", async () => {
        api.configMutate.mockRejectedValueOnce(
            new SettingsRequestError("Settings changed", 409),
        );
        await render(<ApplicationPage />);
        await click("Integrations");
        await act(async () => integrationSwitch("Enable OpenAI").click());
        expect(
            integrationSwitch("Enable OpenAI").getAttribute("aria-checked"),
        ).toBe("false");
        expect(
            integrationSwitch("Enable OpenAI").getAttribute("aria-disabled"),
        ).toBe("true");
        config = { ...config, version: 2 };
        await click("Reload settings");
        await act(async () => integrationSwitch("Enable OpenAI").click());
        expect(api.configMutate).toHaveBeenLastCalledWith({
            version: 2,
            values: { is_openai_api_enabled: true },
        });
    });
    it("reloads a modal conflict without dropping the credential draft", async () => {
        api.configMutate.mockRejectedValueOnce(
            new SettingsRequestError("Settings changed", 409),
        );
        await render(<ApplicationPage />);
        await click("Integrations");
        await click("Configure OpenAI");
        await input("OpenAI API key", "replacement-key");
        await submit();
        expect(button("Save credentials").disabled).toBe(true);
        config = { ...config, version: 2 };
        await click("Reload and keep draft");
        expect(field("OpenAI API key").value).toBe("replacement-key");
        await submit();
        expect(api.configMutate).toHaveBeenLastCalledWith({
            version: 2,
            values: { openai_api_key: "replacement-key" },
        });
    });
    it("serializes immediate integration saves while a request is pending", async () => {
        let finish: ((state: InstanceConfigState) => void) | undefined;
        api.configMutate.mockImplementationOnce(
            () =>
                new Promise<InstanceConfigState>((resolve) => {
                    finish = resolve;
                }),
        );
        await render(<ApplicationPage />);
        await click("Integrations");
        await act(async () => integrationSwitch("Enable OpenAI").click());
        expect(
            integrationSwitch("Enable Brandfetch").getAttribute(
                "aria-disabled",
            ),
        ).toBe("true");
        await act(async () => integrationSwitch("Enable Brandfetch").click());
        expect(api.configMutate).toHaveBeenCalledTimes(1);
        await act(async () =>
            finish?.({
                ...config,
                version: 2,
                values: { ...config.values, is_openai_api_enabled: true },
            }),
        );
        expect(
            integrationSwitch("Enable OpenAI").getAttribute("aria-checked"),
        ).toBe("true");
    });
    it.each([401, 403])(
        "clears integration credential drafts after access failure %s",
        async (status) => {
            api.configMutate.mockRejectedValueOnce(
                new SettingsRequestError("Access denied", status),
            );
            await render(<ApplicationPage />);
            await click("Integrations");
            await click("Configure OpenAI");
            await input("OpenAI API key", "private-draft");
            await submit();
            expect(document.querySelector('[role="dialog"]')).toBeNull();
            expect(container.textContent).toContain(
                "administrator access is no longer available",
            );
        },
    );
    it("keeps Stripe keys in personal Income connections", async () => {
        await render(<ApplicationPage />);
        await click("Integrations");
        await click("Configure Stripe");
        const dialog = document.querySelector('[role="dialog"]');
        expect(dialog?.textContent).toContain(
            "Each person manages their Stripe accounts and keys in Income",
        );
        expect(dialog?.querySelector("a")?.getAttribute("href")).toBe(
            "/income",
        );
        expect(dialog?.querySelector("input")).toBeNull();
    });
    it("focuses invalid integration input without sending a save", async () => {
        await render(<ApplicationPage />);
        await click("Integrations");
        await click("Configure Brandfetch");
        await input("Brandfetch client ID", "x".repeat(201));
        await submit();
        expect(api.configMutate).not.toHaveBeenCalled();
        expect(field("Brandfetch client ID").getAttribute("aria-invalid")).toBe(
            "true",
        );
        await vi.waitFor(() =>
            expect(document.activeElement).toBe(field("Brandfetch client ID")),
        );
        expect(
            document.querySelector('[role="dialog"] [role="alert"]'),
        ).not.toBeNull();
    });
    it("moves keyboard focus between tabs without changing the active panel", async () => {
        await render(<ApplicationPage />);
        const general = button("General");
        const integrations = button("Integrations");
        await act(async () => {
            general.focus();
            general.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "ArrowRight",
                    bubbles: true,
                    cancelable: true,
                }),
            );
        });
        expect(document.activeElement).toBe(integrations);
        expect(general.getAttribute("aria-selected")).toBe("true");
        expect(integrations.getAttribute("aria-selected")).toBe("false");
        // jsdom does not perform native button keyboard activation.
        await click("Integrations");
        expect(integrations.getAttribute("aria-selected")).toBe("true");
        const panel = document.getElementById(
            integrations.getAttribute("aria-controls") ?? "",
        );
        expect(panel?.getAttribute("aria-labelledby")).toBe(integrations.id);
        expect(panel?.hidden).toBe(false);
        expect(
            field("Application name")
                .closest('[role="tabpanel"]')
                ?.hasAttribute("hidden"),
        ).toBe(true);
        await act(async () =>
            integrations.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "ArrowLeft",
                    bubbles: true,
                }),
            ),
        );
        expect(document.activeElement).toBe(general);
    });
    it("associates field labels with inputs and exposes credential fields as passwords", async () => {
        await render(<ApplicationPage />);
        for (const label of [
            "Application name",
            "Default currency",
            "Default time zone",
            "API request timeout",
            "Discord role ID",
        ])
            expect(field(label).id).not.toBe("");
        expect(field("Application name").required).toBe(true);
        expect(field("Default currency").getAttribute("role")).toBe("combobox");
        expect(field("Default time zone").getAttribute("role")).toBe(
            "combobox",
        );
        await click("Integrations");
        await click("Configure Redbark");
        expect(field("Redbark API key").type).toBe("password");
        expect(field("Redbark API key").id).not.toBe("");
    });
    it("reveals and focuses the invalid field after submitting another settings tab", async () => {
        await render(<ApplicationPage />);
        await input("Discord role ID", "invalid-role");
        await submit();
        expect(api.configMutate).not.toHaveBeenCalled();
        expect(button("Notifications").getAttribute("aria-selected")).toBe(
            "true",
        );
        await vi.waitFor(() =>
            expect(document.activeElement).toBe(field("Discord role ID")),
        );
        const invalid = field("Discord role ID");
        expect(invalid.getAttribute("aria-invalid")).toBe("true");
        expect(
            invalid
                .getAttribute("aria-describedby")
                ?.split(" ")
                .some(
                    (id) =>
                        document.getElementById(id)?.getAttribute("role") ===
                        "alert",
                ),
        ).toBe(true);
    });
    it("prevents focus and opening an environment-managed time zone", async () => {
        config = {
            ...config,
            overrides: { ...config.overrides, timezone: true },
        };
        await render(<ApplicationPage />);
        const timezone = field("Default time zone");
        expect(timezone.matches(":disabled")).toBe(true);
        await act(async () => {
            field("Application name").focus();
            timezone.focus();
            timezone.click();
        });
        expect(document.activeElement).toBe(field("Application name"));
        expect(timezone.getAttribute("aria-expanded")).toBe("false");
        expect(api.configMutate).not.toHaveBeenCalled();
    });
    it("saves only changed values and leaves environment managed fields disabled", async () => {
        config = {
            ...config,
            overrides: {
                ...config.overrides,
                instance_name: true,
                redbark_api_key: true,
                timezone: true,
            },
        };
        await render(<ApplicationPage />);
        expect(field("Application name").disabled).toBe(true);
        expect(field("Default time zone").disabled).toBe(true);
        expect(container.textContent).toContain("STASH_INSTANCE_NAME");
        expect(container.textContent).toContain("STASH_TIMEZONE");
        await input("Application URL", "https://stash.example.com");
        await submit();
        expect(api.configMutate).toHaveBeenLastCalledWith({
            version: 1,
            values: { instance_url: "https://stash.example.com" },
        });
        expect(field("Resend API key").value).toBe("");
        await click("Integrations");
        await click("Configure Redbark");
        expect(field("Redbark API key").disabled).toBe(true);
        expect(
            document.querySelector('[role="dialog"]')?.textContent,
        ).toContain("STASH_REDBARK_API_KEY");
    });
    it("keeps the draft after a conflict and retries against the reloaded version", async () => {
        api.configMutate.mockRejectedValueOnce(
            new SettingsRequestError("Settings changed", 409),
        );
        await render(<ApplicationPage />);
        await input("Application name", "My Stash");
        await submit();
        expect(container.textContent).toContain("Settings changed");
        expect(button("Save changes").disabled).toBe(true);
        config = { ...config, version: 2 };
        await click("Reload and keep draft");
        expect(field("Application name").value).toBe("My Stash");
        expect(container.querySelector('[role="alert"]')).toBeNull();
        await submit();
        expect(api.configMutate).toHaveBeenLastCalledWith({
            version: 2,
            values: { instance_name: "My Stash" },
        });
        expect(container.textContent).toContain("Application settings saved.");
    });
    it.each([401, 403])(
        "clears credential drafts immediately when a save loses access (%s)",
        async (status) => {
            api.configMutate.mockRejectedValueOnce(
                new SettingsRequestError("Access denied", status),
            );
            await render(<ApplicationPage />);
            await input("Resend API key", "new-private-key");
            await submit();
            expect(
                container.querySelector('input[type="password"]'),
            ).toBeNull();
            expect(container.textContent).toContain(
                "administrator access is no longer available",
            );
        },
    );
    it("omits unchanged write-only secrets, supplies replacements, and explicitly clears selected credentials", async () => {
        await render(<ApplicationPage />);
        await submit();
        expect(api.configMutate).not.toHaveBeenCalled();
        await input("Resend API key", "re_replacement");
        await input("Twilio auth token", "0123456789abcdef0123456789abcdef");
        await submit();
        expect(api.configMutate.mock.lastCall?.[0]).toEqual({
            version: 1,
            values: {
                notify_email_resend_api_key: "re_replacement",
                notify_sms_twilio_auth_token:
                    "0123456789abcdef0123456789abcdef",
            },
        });
        await click("Notifications");
        await click("Remove Resend API key");
        await click("Remove Twilio auth token");
        await submit();
        expect(api.configMutate.mock.lastCall?.[0]).toMatchObject({
            values: {
                notify_email_resend_api_key: "",
                notify_sms_twilio_auth_token: "",
            },
        });
    });
    it("retains drafts through refreshes and requires a reload decision at a new version", async () => {
        await render(<ApplicationPage />);
        await input("Application name", "New title");
        await input("Resend API key", "draft-secret");
        admin = { ...admin, userCount: 52 };
        await render(<ApplicationPage />);
        expect(field("Application name").value).toBe("New title");
        expect(field("Resend API key").value).toBe("draft-secret");
        admin = { ...admin, version: 2 };
        config = { ...config, version: 2 };
        await render(<ApplicationPage />);
        expect(field("Application name").value).toBe("New title");
        expect(field("Resend API key").value).toBe("draft-secret");
        expect(button("Save changes").disabled).toBe(true);
        await click("Discard draft and reload");
        expect(field("Application name").value).toBe("Stash");
        expect(field("Resend API key").value).toBe("");
    });
    it("reveals the notification tab when an inactive provider field is invalid", async () => {
        await render(<ApplicationPage />);
        await act(async () =>
            field("Twilio sending number").dispatchEvent(
                new Event("invalid", { cancelable: true }),
            ),
        );
        expect(button("Notifications").getAttribute("aria-selected")).toBe(
            "true",
        );
        expect(window.location.hash).toBe("#providers");
        await act(async () =>
            field("Application name").dispatchEvent(
                new Event("invalid", { cancelable: true }),
            ),
        );
        expect(button("General").getAttribute("aria-selected")).toBe("true");
    });
    it("keeps role drafts across tab switches and resets them when paging", async () => {
        await render(<ApplicationPage />);
        await click("Users");
        await choose("Role for person", "Admin");
        await click("Activity");
        await click("Users");
        expect(field("Role for person").textContent).toContain("Admin");
        await click("Update role for person");
        expect(api.mutate).toHaveBeenLastCalledWith({
            action: "role",
            userId: "person",
            role: "admin",
        });
        await click("Next");
        expect(api.admin).toHaveBeenLastCalledWith(2);
        expect(button("Users").getAttribute("aria-selected")).toBe("true");
        expect(button("Update role for person").disabled).toBe(true);
        expect(button("Next").disabled).toBe(true);
    });
    it("disables saving secrets and key generation until encryption is ready", async () => {
        admin.encryptionReady = false;
        await render(<ApplicationPage />);
        expect(field("Resend API key").disabled).toBe(true);
        expect(field("Twilio auth token").disabled).toBe(true);
        expect(button("Generate push keys").disabled).toBe(true);
        admin = { ...admin, encryptionReady: true, version: 2 };
        await render(<ApplicationPage />);
        await click("Notifications");
        await click("Generate push keys");
        expect(api.mutate).toHaveBeenCalledWith({
            action: "generate_push_keys",
        });
    });
});

describe.each(["notifications", "application"] as const)(
    "%s refresh failures",
    (kind) => {
        it("preserves the draft through a failed background refresh and recovery", async () => {
            const page = () =>
                kind === "notifications" ? (
                    <NotificationsPage />
                ) : (
                    <ApplicationPage />
                );
            const label =
                kind === "notifications"
                    ? "Delivery time zone"
                    : "Application name";
            const draft =
                kind === "notifications" ? "Europe/London" : "Draft title";
            const query = kind === "notifications" ? api.user : api.admin;
            await render(page());
            await input(label, draft);
            query.mockReturnValue({
                data: kind === "notifications" ? user : admin,
                isPending: false,
                isError: true,
                isFetching: false,
                error: new Error("Offline"),
                refetch: api.refetch,
            });
            await render(page());
            expect(field(label).value).toBe(draft);
            expect(
                container.querySelector('[role="alert"]')?.textContent,
            ).toContain("last loaded information");
            await click("Retry update");
            expect(api.refetch).toHaveBeenCalledTimes(1);
            query.mockReturnValue({
                data: kind === "notifications" ? user : admin,
                isPending: false,
                isError: false,
                isFetching: false,
                error: null,
                refetch: api.refetch,
            });
            await render(page());
            expect(field(label).value).toBe(draft);
            expect(container.querySelector('[role="alert"]')).toBeNull();
        });

        it.each([401, 403])(
            "removes cached settings and drafts on access failure %s",
            async (status) => {
                const page = () =>
                    kind === "notifications" ? (
                        <NotificationsPage />
                    ) : (
                        <ApplicationPage />
                    );
                const query = kind === "notifications" ? api.user : api.admin;
                await render(page());
                expect(container.querySelector("form")).not.toBeNull();
                query.mockReturnValue({
                    data: kind === "notifications" ? user : admin,
                    isPending: false,
                    isError: true,
                    isFetching: false,
                    error: new SettingsRequestError("Access denied", status),
                    refetch: api.refetch,
                });
                await render(page());
                expect(container.querySelector("form")).toBeNull();
                expect(container.textContent).toContain("Access denied");
            },
        );
    },
);

describe("digest preview", () => {
    it("follows the latest completed month until a reader chooses a historical month", async () => {
        const preview = (latest: string) => (
            <DigestPreview latest={latest} heading={<h2>Preview</h2>} />
        );
        await render(preview("2026-09"));
        await render(preview("2026-10"));
        expect(container.querySelector("iframe")?.title).toBe(
            "Monthly digest for 2026-10",
        );

        await choose("Month", "August");
        await render(preview("2026-11"));
        expect(container.querySelector("iframe")?.title).toBe(
            "Monthly digest for 2026-08",
        );

        await render(preview("2026-07"));
        expect(container.querySelector("iframe")?.title).toBe(
            "Monthly digest for 2026-07",
        );
    });

    it("changes the sandboxed iframe month and clamps a future selection to the latest completed month", async () => {
        await render(
            <DigestPreview latest="2026-09" heading={<h2>Preview</h2>} />,
        );
        expect(container.querySelector("iframe")?.getAttribute("src")).toBe(
            "/api/notifications/digest?month=2026-09-01",
        );
        expect(container.querySelector("iframe")?.getAttribute("sandbox")).toBe(
            "",
        );
        await choose("Year", "2025");
        await choose("Month", "December");
        expect(container.querySelector("iframe")?.title).toBe(
            "Monthly digest for 2025-12",
        );
        await choose("Year", "2026");
        expect(container.querySelector("iframe")?.getAttribute("src")).toBe(
            "/api/notifications/digest?month=2026-09-01",
        );
        await act(async () => field("Month").click());
        const december = [
            ...document.querySelectorAll<HTMLElement>('[role="option"]'),
        ].find((item) => item.textContent === "December");
        expect(december?.getAttribute("aria-disabled")).toBe("true");
    });
});
