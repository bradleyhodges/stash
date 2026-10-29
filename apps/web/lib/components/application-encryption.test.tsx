import { publicInstanceConfig } from "@repo/database/instance-config/resolve";
import { instanceConfigFields } from "@repo/database/instance-config/schema";
import { settingsSchema } from "@repo/notifications/schemas";
import type { AdminSettingsState } from "@repo/notifications/store";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ApplicationSections } from "../../app/components/settings/application/sections";
import { SettingsForm } from "../../app/components/settings/application/settings-form";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("@/lib/notifications/client", () => ({
    useSettingsMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/instance-config/client", () => ({
    useInstanceVersion: () => ({
        data: { installedVersion: "1.0.0", status: "disabled" },
        isPending: false,
    }),
    useInstanceConfigMutation: () => ({
        mutateAsync: vi.fn(),
        isPending: false,
        reset: vi.fn(),
    }),
}));

const sections: ApplicationSections = {
    identity: "Application identity",
    schedule: "Monthly digest schedule",
    connections: null,
    providers: { email: "Email", sms: "SMS", push: "Push", discord: "Discord" },
    users: null,
    processing: null,
    deliveries: null,
    audit: null,
    accessDescription: null,
};

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

it.each([true, false])(
    "gates credential entry on server encryption readiness and has one digest schedule (ready: %s)",
    async (encryptionReady) => {
        const state: AdminSettingsState = {
            settings: settingsSchema.parse({}),
            version: 1,
            updatedAt: "2026-10-21T00:00:00Z",
            credentials: { resend: false, twilio: false, push: false },
            encryptionReady,
            users: [],
            userCount: 0,
            page: 1,
            history: [],
            audit: [],
            job: null,
        };
        await act(async () =>
            root.render(
                <SettingsForm
                    state={state}
                    config={publicInstanceConfig(
                        {
                            version: 1,
                            updated_at: state.updatedAt,
                            values: instanceConfigFields.parse({}),
                        },
                        {},
                    )}
                    reloadConfig={vi.fn()}
                    page={1}
                    setPage={vi.fn()}
                    tab="general"
                    setTab={vi.fn()}
                    sections={sections}
                />,
            ),
        );
        const credentials = [
            ...container.querySelectorAll<HTMLInputElement>(
                'input[type="password"]',
            ),
        ];
        expect(credentials.length).toBeGreaterThan(0);
        for (const credential of credentials) {
            expect(credential.disabled).toBe(!encryptionReady);
            expect(credential.value).toBe("");
        }
        if (!encryptionReady)
            expect(container.textContent).toContain(
                "Configure STASH_ENCRYPTION_KEY on the server before saving credentials.",
            );
        const form = container.querySelector("form");
        if (!form) throw new Error("Missing settings form");
        const data = new FormData(form);
        const timezoneLabels = [...form.querySelectorAll("label")].filter(
            (label) => label.textContent === "Default time zone",
        );
        expect(timezoneLabels).toHaveLength(1);
        expect(
            document.getElementById(timezoneLabels[0].htmlFor)?.textContent,
        ).toBe(state.settings.timezone);
        expect(data.getAll("digest_day")).toEqual(["2"]);
        expect(data.getAll("digest_hour")).toEqual(["18"]);
    },
);
