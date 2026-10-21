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
    "shows server encryption readiness and only one digest schedule (ready: %s)",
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
                    page={1}
                    setPage={vi.fn()}
                    tab="general"
                    setTab={vi.fn()}
                    sections={sections}
                />,
            ),
        );
        const encryption = [...container.querySelectorAll("section")].find(
            (section) =>
                section
                    .querySelector("header")
                    ?.textContent?.includes("Encryption keys"),
        );
        expect(encryption).toBeDefined();
        expect(encryption?.textContent).toContain(
            encryptionReady ? "Ready" : "Setup required",
        );
        expect(encryption?.textContent).toContain(
            "Provider credential encryption",
        );
        expect(encryption?.querySelector("input, [role=combobox]")).toBeNull();
        const form = container.querySelector("form");
        if (!form) throw new Error("Missing settings form");
        const data = new FormData(form);
        const timezoneLabels = [...form.querySelectorAll("label")].filter(
            (label) => label.textContent === "Default delivery time zone",
        );
        expect(timezoneLabels).toHaveLength(1);
        expect(
            document.getElementById(timezoneLabels[0].htmlFor)?.textContent,
        ).toBe(state.settings.timezone);
        expect(data.getAll("digestDay")).toEqual([
            String(state.settings.digestDay),
        ]);
        expect(data.getAll("digestHour")).toEqual([
            String(state.settings.digestHour),
        ]);
    },
);
