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
import { ApplicationPage } from "../../app/components/settings/application/application-page";
import { DigestPreview } from "../../app/components/settings/digest/digest-preview";
import { NotificationsPage } from "../../app/components/settings/notifications/notifications-page";
import { SettingsRequestError } from "../notifications/settings-response";

const api = vi.hoisted(() => ({
    user: vi.fn(),
    admin: vi.fn(),
    mutate: vi.fn(),
    refetch: vi.fn(),
    currentPushHash: vi.fn(),
    registerPush: vi.fn(),
    unsubscribeCurrentPush: vi.fn(),
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("@/lib/notifications/client", () => ({
    useNotificationSettings: api.user,
    useApplicationSettings: api.admin,
    useSettingsMutation: () => ({ mutateAsync: api.mutate, isPending: false }),
}));
vi.mock("@/lib/notifications/push", () => ({
    currentPushHash: api.currentPushHash,
    registerPush: api.registerPush,
    unsubscribeCurrentPush: api.unsubscribeCurrentPush,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), promise: vi.fn() } }));

let root: Root;
let container: HTMLDivElement;
let user: UserNotificationState;
let admin: AdminSettingsState;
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
    api.currentPushHash.mockResolvedValue(null);
    api.unsubscribeCurrentPush.mockResolvedValue(undefined);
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
    const element = [...container.querySelectorAll("label")].find(
        (item) => item.textContent?.replace(/Optional$/, "").trim() === label,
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
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing settings form");
    await act(async () =>
        form.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
}
async function check(label: string) {
    const element = [...container.querySelectorAll("label")].find((item) =>
        item.textContent?.startsWith(label),
    );
    const checkbox =
        element?.querySelector<HTMLButtonElement>('[role="checkbox"]');
    if (!checkbox) throw new Error(`Missing checkbox: ${label}`);
    await act(async () => checkbox.click());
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
    it("unsubscribes the current browser before removing the server record and stops if local cleanup fails", async () => {
        api.currentPushHash.mockResolvedValue("current-device");
        user.devices = [
            {
                id: "device",
                label: "This browser",
                endpoint_hash: "current-device",
                created_at: "2026-10-01T00:00:00Z",
                last_used_at: null,
            },
        ];
        await render(<NotificationsPage />);
        await click("Web push (0)");
        api.unsubscribeCurrentPush.mockRejectedValueOnce(new Error("Offline"));
        await click("Remove device");
        expect(api.mutate).not.toHaveBeenCalled();
        expect(container.textContent).toContain(
            "Could not unsubscribe this browser",
        );
        await click("Remove device");
        expect(api.mutate).toHaveBeenCalledWith({
            action: "unsubscribe",
            id: "device",
        });
        expect(api.unsubscribeCurrentPush).toHaveBeenCalledTimes(2);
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
    it("omits unchanged write-only secrets, supplies replacements, and explicitly clears selected credentials", async () => {
        await render(<ApplicationPage />);
        await submit();
        expect(api.mutate).toHaveBeenLastCalledWith({
            action: "settings",
            version: 1,
            settings: admin.settings,
        });
        await input("Resend API key", "re_replacement");
        await input("Auth token", "0123456789abcdef0123456789abcdef");
        await submit();
        expect(api.mutate.mock.lastCall?.[0]).toMatchObject({
            resendToken: "re_replacement",
            twilioAuthToken: "0123456789abcdef0123456789abcdef",
        });
        await click("Notification providers");
        await click("Remove saved email credentials");
        await check("Remove saved Resend key");
        await click("SMS");
        await click("Remove saved SMS credentials");
        await check("Remove saved Twilio token");
        await submit();
        expect(api.mutate.mock.lastCall?.[0]).toMatchObject({
            resendToken: "",
            twilioAuthToken: "",
        });
    });
    it("retains settings drafts at the same version and resets secrets at a new version", async () => {
        await render(<ApplicationPage />);
        await input("Application name", "New title");
        await input("Resend API key", "draft-secret");
        admin = { ...admin, userCount: 52 };
        await render(<ApplicationPage />);
        expect(field("Application name").value).toBe("New title");
        expect(field("Resend API key").value).toBe("draft-secret");
        admin = { ...admin, version: 2 };
        await render(<ApplicationPage />);
        expect(field("Application name").value).toBe("Stash");
        expect(field("Resend API key").value).toBe("");
    });
    it("reveals both provider tab levels when an inactive provider field is invalid", async () => {
        await render(<ApplicationPage />);
        await act(async () =>
            field("Sending number").dispatchEvent(
                new Event("invalid", { cancelable: true }),
            ),
        );
        expect(
            button("Notification providers").getAttribute("aria-selected"),
        ).toBe("true");
        expect(button("SMS").getAttribute("aria-selected")).toBe("true");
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
        await click("Update role");
        expect(api.mutate).toHaveBeenLastCalledWith({
            action: "role",
            userId: "person",
            role: "admin",
        });
        await click("Next");
        expect(api.admin).toHaveBeenLastCalledWith(2);
        expect(button("Users").getAttribute("aria-selected")).toBe("true");
        expect(button("Update role").disabled).toBe(true);
        expect(button("Next").disabled).toBe(true);
    });
    it("disables saving secrets and key generation until encryption is ready", async () => {
        admin.encryptionReady = false;
        await render(<ApplicationPage />);
        expect(field("Resend API key").disabled).toBe(true);
        expect(field("Auth token").disabled).toBe(true);
        expect(button("Generate push keys").disabled).toBe(true);
        admin = { ...admin, encryptionReady: true, version: 2 };
        await render(<ApplicationPage />);
        await click("Notification providers");
        await click("Web push");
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
