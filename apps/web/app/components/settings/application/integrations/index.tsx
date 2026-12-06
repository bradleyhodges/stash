"use client";

import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import type { InstanceConfigPatch } from "@repo/database/instance-config/schema";
import { cn } from "@repo/design-system/lib/utils";
import { type ReactElement, useRef, useState } from "react";
import { useInstanceConfigMutation } from "@/lib/instance-config/client";
import {
    SettingsRequestError,
    settingsAccessDenied,
} from "@/lib/notifications/settings-response";
import styles from "../../../wealth/shared/workspace-motion.module.css";
import { IntegrationCard } from "./card";
import { INTEGRATIONS, type IntegrationDefinition } from "./definitions";

/** Serializes changes across integration cards so every write uses a consistent configuration revision. */
export const IntegrationsPanel = ({
    state,
    reload,
    encryptionReady,
}: {
    state: InstanceConfigState;
    reload: () => Promise<InstanceConfigState>;
    encryptionReady: boolean;
}): ReactElement => {
    const [snapshot, setSnapshot] = useState(state);
    const [pending, setPending] = useState<string | null>(null);
    const [error, setError] = useState<{
        id: string;
        message: string;
        conflict: boolean;
    } | null>(null);
    const [denied, setDenied] = useState(false);
    const [message, setMessage] = useState("");
    const inFlight = useRef(false);
    const mutation = useInstanceConfigMutation();
    if (state.version > snapshot.version) setSnapshot(state);

    /**
     * Saves a versioned integration patch and ties any failure to its card.
     *
     * @param integration - The integration whose settings were edited.
     * @param input - The versioned patch to submit.
     *
     * @throws If another integration is being saved or the server rejects the patch.
     */
    const save = async (
        integration: IntegrationDefinition,
        input: InstanceConfigPatch,
    ): Promise<void> => {
        if (inFlight.current)
            throw new Error(
                "Another integration is being saved. Try again when it finishes.",
            );
        inFlight.current = true;
        setPending(integration.id);
        setError(null);
        setMessage("");
        mutation.reset();
        try {
            const saved = await mutation.mutateAsync(input);
            setSnapshot(saved);
            setMessage(`${integration.name} settings saved.`);
        } catch (cause) {
            if (settingsAccessDenied(cause)) setDenied(true);
            setError({
                id: integration.id,
                message:
                    cause instanceof Error
                        ? cause.message
                        : "Integration could not be saved.",
                conflict:
                    cause instanceof SettingsRequestError &&
                    cause.status === 409,
            });
            throw cause;
        } finally {
            inFlight.current = false;
            setPending(null);
        }
    };

    /**
     * Refreshes the shared configuration for a card that may have a stale revision.
     *
     * @param id - The integration that requested the refresh.
     *
     * @returns The latest instance configuration.
     *
     * @throws If the current settings could not be loaded.
     */
    const refresh = async (id: string): Promise<InstanceConfigState> => {
        setPending(id);
        try {
            const latest = await reload();
            setSnapshot(latest);
            setError(null);

            return latest;
        } catch (cause) {
            if (settingsAccessDenied(cause)) setDenied(true);
            setError({
                id,
                message:
                    cause instanceof Error
                        ? cause.message
                        : "Settings could not be loaded.",
                conflict: true,
            });
            throw cause;
        } finally {
            setPending(null);
        }
    };

    if (denied)
        return (
            <p role="alert">
                Your administrator access is no longer available. Reload the
                page to continue.
            </p>
        );

    return (
        <div
            className={cn("mt-0! space-y-4 p-0!", styles.section)}
            data-slot="panel"
        >
            <div className="flex min-w-0 flex-col gap-1 rounded-2xl bg-accent p-10 lg:mb-8 xl:-mx-10">
                <h1 className="flex items-center gap-2.5 text-xl! leading-tight font-bold tracking-tight sm:text-[1.3rem]!">
                    Integrations
                </h1>

                <p className="max-w-3xl text-base leading-5 text-kumo-subtle dark:text-kumo-subtle">
                    Configure the external services that Stash uses to enrich
                    your wealth data and show you relevant insights.
                </p>
            </div>

            <section data-slot="frame-panel">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {INTEGRATIONS.map((integration) => (
                        <IntegrationCard
                            key={integration.id}
                            integration={integration}
                            state={snapshot}
                            busy={pending !== null}
                            saving={pending === integration.id}
                            encryptionReady={encryptionReady}
                            error={error?.id === integration.id ? error : null}
                            save={(input) => save(integration, input)}
                            reload={() => refresh(integration.id)}
                        />
                    ))}
                </div>

                {message && (
                    <p role="status" className="text-sm">
                        {message}
                    </p>
                )}
            </section>
        </div>
    );
};
