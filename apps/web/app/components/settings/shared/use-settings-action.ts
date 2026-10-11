"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useSettingsMutation } from "@/lib/notifications/client";

export type SettingsAction = (
    command: unknown,
    success: string,
) => Promise<void>;

/** Keep one mutation and feedback state for all actions in a settings draft. */
export function useSettingsAction(admin = false) {
    const mutation = useSettingsMutation(admin);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const action: SettingsAction = async (command, success) => {
        setError("");
        setMessage("");
        try {
            await mutation.mutateAsync(command);
            setMessage(success);
            toast.success(success);
        } catch (failure) {
            setError(
                failure instanceof Error ? failure.message : "Please try again",
            );
        }
    };
    return { mutation, error, setError, message, setMessage, action };
}
