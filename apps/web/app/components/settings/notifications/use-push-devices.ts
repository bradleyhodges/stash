"use client";

import { useEffect, useState } from "react";

import {
    currentPushHashes,
    registerPush,
    unsubscribeCurrentPush,
} from "@/lib/notifications/push";

import type { useSettingsAction } from "../shared/use-settings-action";

type DeviceActions = Pick<
    ReturnType<typeof useSettingsAction>,
    "mutation" | "action" | "setError" | "setMessage"
>;

/** Registration rolls back only a new browser subscription when persistence fails. */
export function usePushDevices(
    publicKey: string,
    { mutation, action, setError, setMessage }: DeviceActions,
) {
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
            .catch(() => {});

        return () => {
            active = false;
        };
    }, []);
    async function add() {
        setError("");
        setBusy(true);
        let result: Awaited<ReturnType<typeof registerPush>> | undefined;
        try {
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
    }
    /** Remove the persisted destination first so a failed write leaves the browser registered. */
    const remove = async (device: {
        id: string;
        endpoint_hash: string;
    }): Promise<void> => {
        setBusy(true);
        try {
            const removed = await action(
                { action: "unsubscribe", id: device.id },
                "Device removed.",
            );
            if (!removed || !currentHashes.has(device.endpoint_hash)) return;

            // Avoid removing a different subscription if this browser changed it in another tab.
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
}

function browserLabel(userAgent: string) {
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
}
