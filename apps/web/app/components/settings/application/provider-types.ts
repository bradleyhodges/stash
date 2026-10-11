import type { ApplicationSettings } from "@repo/notifications/schemas";
import type { AdminSettingsState } from "@repo/notifications/store";

export interface CredentialDraft {
    resend: string;
    twilio: string;
    clearResend: boolean;
    clearTwilio: boolean;
}
export interface ProviderFieldsProps {
    state: AdminSettingsState;
    settings: ApplicationSettings;
    onChange: (patch: Partial<ApplicationSettings>) => void;
    credentials: CredentialDraft;
    onCredentialChange: (patch: Partial<CredentialDraft>) => void;
}
