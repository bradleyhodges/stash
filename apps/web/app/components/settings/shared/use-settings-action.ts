"use client";

import { useState } from "react";
import { toast } from "sonner";

import { useSettingsMutation } from "@/lib/notifications/client";

export type SettingsAction = (
    command: unknown,
    success: string,
) => Promise<boolean>;

/** Keep one mutation and feedback state for all actions in a settings draft. */
export function useSettingsAction(admin = false) {
    const mutation = useSettingsMutation(admin);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const action: SettingsAction = async (command, success) => {
        setError("");
        setMessage("");
        try {
            const promise = mutation.mutateAsync(command);
            toast.promise(promise, {
                loading: "Saving…",
                success,
                error: (failure: unknown) =>
                    failure instanceof Error
                        ? failure.message
                        : "Please try again",
            });
            await promise;
            setMessage(success);

            return true;
        } catch (failure) {
            setError(
                failure instanceof Error ? failure.message : "Please try again",
            );

            return false;
        }
    };

    return { mutation, error, setError, message, setMessage, action };
}
