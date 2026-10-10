"use client";

import { useTheme } from "@repo/design-system/providers/theme";
import { useSyncExternalStore } from "react";
import { WeekPreference } from "@/app/components/income/week-preference";
import { SelectField } from "@/app/components/wealth/form";
import {
    Section,
    TextLink,
    Workspace,
} from "@/app/components/wealth/workspace";
import { useUser } from "@/app/context/user/useUser";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Preferences",
});


const subscribe = () => () => {};

export default function PreferencesPage() {
    const { theme, setTheme } = useTheme();
    const mounted = useSyncExternalStore(
        subscribe,
        () => true,
        () => false,
    );
    const user = useUser();
    return (
        <Workspace refined title="Preferences">
            <div className="grid items-start gap-6 lg:grid-cols-2">
                <Section
                    title="Appearance"
                    help="Choose how Stash looks on this device. Your theme follows this browser."
                >
                    <div className="min-w-0">
                        <SelectField
                            label="Colour theme"
                            value={mounted ? (theme ?? "system") : "system"}
                            onValueChange={(value) => setTheme(value)}
                            disabled={!mounted}
                        >
                            <option value="system">Use device setting</option>
                            <option value="light">Light</option>
                            <option value="dark">Dark</option>
                        </SelectField>
                    </div>
                </Section>
                <Section
                    title="Calendar"
                    help="Choose the first day shown in your bills calendar."
                >
                    <WeekPreference />
                </Section>
                <Section title="Your account">
                    <dl className="grid grid-cols-[80px_minmax(0,1fr)] gap-3 text-sm sm:grid-cols-[110px_minmax(0,1fr)] [&_dd]:break-words">
                        <dt className="text-kumo-subtle">Name</dt>
                        <dd>{user?.user?.name ?? "Not provided"}</dd>
                        <dt className="text-kumo-subtle">Email</dt>
                        <dd>{user?.user?.email ?? "Not provided"}</dd>
                    </dl>
                    <div className="flex flex-wrap gap-5 text-sm">
                        <TextLink href="/settings/notifications">
                            Notifications and monthly digest
                        </TextLink>
                        {user?.user?.role === "admin" && (
                            <TextLink href="/settings/application">
                                Application settings
                            </TextLink>
                        )}
                    </div>
                </Section>
                <Section
                    title="Your finances"
                    help="Reports currently total Australian dollars. Each record keeps its own currency, and other currencies are shown separately."
                >
                    <div className="grid gap-4 sm:grid-cols-2">
                        <TextLink href="/accounts">
                            Bank connections and balances
                        </TextLink>
                        <TextLink href="/rules">Transaction rules</TextLink>
                        <TextLink href="/income">Income and Stripe</TextLink>
                        <TextLink href="/planning">
                            Planning assumptions
                        </TextLink>
                    </div>
                </Section>
            </div>
        </Workspace>
    );
}
