import type { FieldPath } from "react-hook-form";
import type { FormSchema } from "@/app/schemas/setup/form";

export type SetupStepId =
    | "initial"
    | "user"
    | "financial-advice"
    | "settings"
    | "redbark"
    | "database"
    | "services-mode"
    | "services-stash-pro"
    | "services-manual"
    | "restore-upload"
    | "restore-stash-pro"
    | "progress"
    | "finish";

export interface SetupStep {
    id: SetupStepId;
    position: number;
    fields: FieldPath<FormSchema>[];
}

export const SETUP_STEPS: SetupStep[] = [
    {
        id: "initial",
        position: 1,
        fields: [],
    },
    {
        id: "financial-advice",
        position: 2,
        fields: ["acceptFinancialAdvice"],
    },
    {
        id: "user",
        position: 3,
        fields: ["name", "username", "email", "password", "confirmPassword"],
    },
    {
        id: "settings",
        position: 4,
        fields: [
            "currency",
            "yearOfBirth",
            "timezone",
            "holidaysCountry",
            "holidaysState",
        ],
    },
    {
        id: "redbark",
        position: 5,
        fields: ["redbarkApiKey"],
    },
    {
        id: "services-mode",
        position: 6,
        fields: ["servicesMode"],
    },
    {
        id: "database",
        position: 7,
        fields: [],
    },
    {
        id: "progress",
        position: 8,
        fields: [],
    },
    {
        id: "finish",
        position: 9,
        fields: [],
    },
    {
        id: "services-stash-pro",
        position: 97,
        fields: ["stashProProductKey"],
    },
    {
        id: "services-manual",
        position: 98,
        fields: [
            "manualServices.coinmarketcapApiKey",
            "manualServices.goldapiApiKey",
            "manualServices.openaiApiKey",
        ],
    },
    {
        id: "restore-upload",
        position: 99,
        fields: [],
    },
    {
        id: "restore-stash-pro",
        position: 100,
        fields: [],
    },
];

export const nextSetupPosition = (position: number): number =>
    position === 97 || position === 98 ? 7 : position + 1;

/**
 * Walks backward through the setup branch selected for the instance's service mode.
 *
 * @param position - The current step position, including special paths.
 * @param servicesMode - The provider path selected earlier in setup.
 *
 * @returns The previous step position.
 */
export const previousSetupPosition = (
    position: number,
    servicesMode: FormSchema["servicesMode"],
): number => {
    if (position === 7) return servicesMode === "stash-pro" ? 97 : 98;
    if (position === 97 || position === 98) return 6;
    if (position === 99 || position === 100) return 1;

    return Math.max(1, position - 1);
};
