"use client";

import { type Dispatch, type SetStateAction, useState } from "react";
import { toast } from "sonner";
import { useSettingsMutation } from "@/lib/notifications/client";

export type SettingsAction = (
    command: unknown,
    success: string,
) => Promise<boolean>;

type SettingsFeedback = {
    mutation: ReturnType<typeof useSettingsMutation>;
    error: string;
    setError: Dispatch<SetStateAction<string>>;
    message: string;
    setMessage: Dispatch<SetStateAction<string>>;
    action: SettingsAction;
};

/** Keep one mutation and feedback state for all actions in a settings draft. */
export const useSettingsAction = (admin: boolean = false): SettingsFeedback => {
    const mutation = useSettingsMutation(admin);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    /**
     * Submits a settings command and reports its outcome in the form and toast.
     *
     * @param command - The request to send to the selected settings endpoint.
     * @param success - The message to display once the server confirms the change.
     *
     * @returns Whether the mutation completed successfully.
     */
    const action: SettingsAction = async (
        command: unknown,
        success: string,
    ): Promise<boolean> => {
        setError("");
        setMessage("");

        try {
            // Use the same request for toast feedback and the form's success state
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
};
