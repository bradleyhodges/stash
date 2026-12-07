import { Tabs } from "@repo/design-system/components/tabs";
import { preferencesSchema } from "@repo/notifications/schemas";
import type { UserNotificationState } from "@repo/notifications/store";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { ChannelPanel } from "../../app/components/settings/notifications/preferences/channel";

it.each(["admin", "user"] as const)(
    "Pro alert preference is explicit and visible only to administrators (%s)",
    async (role) => {
        const container = document.createElement("div");
        document.body.append(container);
        const root = createRoot(container);
        const toggle = vi.fn();
        const preferences = preferencesSchema.parse({});
        const state: UserNotificationState = {
            version: 0,
            preferences,
            discordConfigured: false,
            devices: [],
            history: [],
            role,
            providers: { email: true, push: false, discord: false, sms: false },
            vapidPublicKey: "",
            digestDay: 2,
            digestHour: 9,
            digestEnabled: false,
        };
        try {
            await act(async () =>
                root.render(
                    <Tabs value="email">
                        <ChannelPanel
                            channel="email"
                            heading="Email"
                            state={state}
                            prefs={preferences}
                            onPhoneChange={vi.fn()}
                            webhook=""
                            onWebhookChange={vi.fn()}
                            clearWebhook={false}
                            onClearWebhookChange={vi.fn()}
                            push={{
                                busy: false,
                                currentHashes: new Set(),
                                add: vi.fn(),
                                remove: vi.fn(),
                            }}
                            busy={false}
                            toggle={toggle}
                            action={vi.fn()}
                            onInvalid={vi.fn()}
                        />
                    </Tabs>,
                ),
            );
            const label = [...container.querySelectorAll("label")].find(
                (element) =>
                    element.textContent?.startsWith("Stash Pro issues"),
            );
            if (role === "user") {
                expect(label).toBeUndefined();
                return;
            }
            expect(label).toBeDefined();
            const control = document.getElementById(label?.htmlFor ?? "");
            expect(control).toBeInstanceOf(HTMLInputElement);
            expect((control as HTMLInputElement).checked).toBe(false);
            await act(async () => (control as HTMLElement).click());
            expect(toggle).toHaveBeenCalledWith("email", "pro_issue", true);
            expect(preferences.email).toEqual([]);
        } finally {
            await act(async () => root.unmount());
            container.remove();
        }
    },
);
