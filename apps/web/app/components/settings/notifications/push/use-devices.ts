"use client";

import { useEffect, useState } from "react";
import {
    currentPushHashes,
    registerPush,
    unsubscribeCurrentPush,
} from "@/lib/notifications/push";
import type { useSettingsAction } from "../../shared/use-settings-action";

type DeviceActions = Pick<
    ReturnType<typeof useSettingsAction>,
    "mutation" | "action" | "setError" | "setMessage"
>;

type PushDevice = { id: string; endpoint_hash: string };

type PushDevicesState = {
    busy: boolean;
    currentHashes: ReadonlySet<string>;
    add: () => Promise<void>;
    remove: (device: PushDevice) => Promise<void>;
};

/** Registration rolls back only a new browser subscription when persistence fails. */
export const usePushDevices = (
    publicKey: string,
    { mutation, action, setError, setMessage }: DeviceActions,
): PushDevicesState => {
    const [busy, setBusy] = useState(false);
    const [currentHashes, setCurrentHashes] = useState<ReadonlySet<string>>(
        () => new Set(),
    );

    useEffect(() => {
        let active = true;
        currentPushHashes()
            .then((hashes) => {
                if (active) setCurrentHashes(new Set(hashes));
            })
            .catch(() => {
                // The saved device list remains usable if the current browser cannot be identified
            });

        return () => {
            active = false;
        };
    }, []);

    /** Persists this browser's subscription and rolls it back if this attempt created it. */
    const add = async (): Promise<void> => {
        setError("");
        setBusy(true);
        let result: Awaited<ReturnType<typeof registerPush>> | undefined;

        try {
            // Register with the browser first so the server receives its endpoint and public keys
            result = await registerPush(publicKey);
            await mutation.mutateAsync({
                action: "subscribe",
                label: browserLabel(navigator.userAgent),
                subscription: {
                    endpoint: result.subscription.endpoint,
                    keys: result.subscription.toJSON().keys,
                },
            });

            setCurrentHashes(new Set(await currentPushHashes()));
            setMessage(
                "This browser is registered. Choose your alerts and save below.",
            );
        } catch (failure) {
            // Preserve a subscription that was already registered before this attempt
            if (result?.created)
                await result.subscription.unsubscribe().catch(() => false);
            setError(
                failure instanceof Error
                    ? failure.message
                    : "Browser registration failed",
            );
        } finally {
            setBusy(false);
        }
    };

    /**
     * Removes the persisted destination before changing its browser subscription.
     *
     * @param device - The saved destination and the endpoint hash to match locally.
     */
    const remove = async (device: PushDevice): Promise<void> => {
        setBusy(true);
        try {
            const removed = await action(
                { action: "unsubscribe", id: device.id },
                "Device removed.",
            );
            if (!removed || !currentHashes.has(device.endpoint_hash)) return;

            // Avoid removing a different subscription if this browser changed it in another tab
            await unsubscribeCurrentPush(device.endpoint_hash);
            const remaining = await currentPushHashes();
            setCurrentHashes(new Set(remaining));
            if (remaining.includes(device.endpoint_hash))
                setError(
                    "Stash removed this device, but the browser kept its subscription.",
                );
        } catch {
            setError(
                "Stash removed this device, but could not unsubscribe this browser.",
            );
        } finally {
            setBusy(false);
        }
    };

    return { busy, currentHashes, add, remove };
};

const browserLabel = (userAgent: string): string => {
    return /iPhone|iPad/.test(userAgent)
        ? "iPhone or iPad"
        : userAgent.includes("Android")
          ? "Android browser"
          : userAgent.includes("Firefox")
            ? "Firefox browser"
            : userAgent.includes("Edg")
              ? "Edge browser"
              : userAgent.includes("Chrome")
                ? "Chrome browser"
                : "Safari browser";
};
