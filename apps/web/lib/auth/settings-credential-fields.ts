import { secretConfigKeys } from "@repo/database/instance-config/schema";

export type SettingsCredentialScope =
    | "instance-settings"
    | "notification-settings"
    | "admin-notification-settings";

const record = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const populated = (value: unknown): boolean =>
    typeof value === "string" && value.trim().length > 0;

/** Require a credential envelope only when the mutation supplies reusable secrets. */
export const hasSettingsCredentials = (
    scope: SettingsCredentialScope,
    input: unknown,
): boolean => {
    if (!record(input)) return false;
    if (scope === "instance-settings") {
        const { values } = input;
        return (
            record(values) &&
            secretConfigKeys.some((key) => populated(values[key]))
        );
    }
    if (scope === "admin-notification-settings")
        return (
            input.action === "settings" &&
            (populated(input.resendToken) || populated(input.twilioAuthToken))
        );

    return (
        input.action === "subscribe" ||
        (input.action === "preferences" && populated(input.discordWebhook))
    );
};
