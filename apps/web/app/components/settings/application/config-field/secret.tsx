import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import type { SecretConfigKey } from "@repo/database/instance-config/schema";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { IconArrowBackUp, IconEraser } from "@tabler/icons-react";
import type { ReactElement, ReactNode } from "react";
import { Field } from "../../../wealth/forms/field";
import type { ConfigFieldCommonProps } from "./index";

interface SecretConfigFieldProps {
    common: ConfigFieldCommonProps;
    credential: InstanceConfigState["secrets"][SecretConfigKey];
    draftValue: string | undefined;
    overridden: boolean;
    encryptionReady: boolean;
    required: boolean;
    advanced?: boolean;
    placeholder?: string;
    onChange: (value: string | undefined) => void;
}

/** Display credential presence without exposing a saved value to the input. */
export const SecretConfigField = (
    props: SecretConfigFieldProps,
): ReactElement => {
    const {
        common,
        credential,
        draftValue,
        overridden,
        encryptionReady,
        required,
        advanced,
        onChange,
    } = props;

    // Only an explicit removal action writes the empty-string deletion sentinel
    const removing = draftValue === "" && !required;
    const canRemove = credential.saved && !overridden && !required;

    return (
        <Field
            {...common}
            type="password"
            value={draftValue ?? ""}
            onChange={(event) => onChange(event.target.value || undefined)}
            data-1p-ignore
            data-bwignore="true"
            autoCorrect="off"
            disabled={common.disabled || removing || !encryptionReady}
            required={required && !credential.configured}
            hint={credentialHint(props, removing)}
            className={cn(
                "peer/input relative",
                overridden &&
                    "pointer-not-allowed border-gray-400/80 bg-gray-200 placeholder:text-xs placeholder:text-gray-700!",
                canRemove && "pr-15 placeholder:text-gray-400!",
                canRemove &&
                    !removing &&
                    "not-placeholder-shown:pr-3.5! [&:not(:placeholder-shown)+div]:pointer-events-none! [&:not(:placeholder-shown)+div]:opacity-0!",
                removing &&
                    "border! border-gray-200 placeholder:text-gray-700! placeholder:italic!",
            )}
            data-removing={removing}
            placeholder={credentialPlaceholder(props, removing)}
            endChildren={
                canRemove && (
                    <CredentialRemovalButton
                        label={common.label}
                        removing={removing}
                        disabled={common.disabled}
                        onClick={() => onChange(removing ? undefined : "")}
                    />
                )
            }
            advanced={advanced}
        />
    );
};

/** Explain the first condition that affects whether this credential can be saved. */
const credentialHint = (
    { common, encryptionReady, overridden, credential }: SecretConfigFieldProps,
    removing: boolean,
): ReactNode => {
    if (!encryptionReady)
        return "Configure STASH_ENCRYPTION_KEY on the server before saving credentials.";

    if (overridden) return common.hint;

    if (removing)
        return (
            <>
                {common.hint}

                <span className="mt-1 flex flex-row items-center gap-1.5 text-xs font-medium">
                    <IconEraser stroke={2} className="-mt-px size-4" />

                    <span>Configured value will be removed when you save.</span>
                </span>
            </>
        );

    return (
        <>
            {common.hint}

            {!credential.configured && "Not yet configured"}
        </>
    );
};

/** Distinguish an untouched saved credential from a pending deletion. */
const credentialPlaceholder = (
    { common, credential, overridden, placeholder }: SecretConfigFieldProps,
    removing: boolean,
): string | undefined => {
    if (overridden) return common.hint;
    if (removing) return "Delete existing value";
    if (credential.configured) return "Leave blank to keep the saved value.";

    return placeholder;
};

/** Offer reversible deletion for a locally saved credential. */
const CredentialRemovalButton = ({
    label,
    removing,
    disabled,
    onClick,
}: {
    label: string;
    removing: boolean;
    disabled: boolean;
    onClick: () => void;
}): ReactElement => {
    const action = removing ? `Keep ${label}` : `Remove ${label}`;

    return (
        <div
            className="absolute top-0 right-0 z-20 h-9 w-11 border-l border-l-kumo-line transition-opacity duration-100 peer-data-[removing=true]/input:border-kumo-line/40!"
            data-slot="end-children"
        >
            <Tooltip>
                <TooltipTrigger
                    delay={400}
                    render={
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={disabled}
                            aria-label={action}
                            onClick={onClick}
                            data-slot="end-children-button"
                            className={cn(
                                "group flex h-9 w-11 items-center justify-center rounded-l-none rounded-r-xl border-0 p-0 pr-1",
                                removing &&
                                    "bg-gray-200 text-gray-500 hover:text-black",
                            )}
                        />
                    }
                >
                    {removing ? (
                        <IconArrowBackUp stroke={2} className="size-5" />
                    ) : (
                        <IconEraser
                            stroke={2}
                            className="size-5 text-kumo-subtle group-hover:text-kumo-default"
                        />
                    )}
                </TooltipTrigger>

                <TooltipContent className="px-2 py-1 text-xs">
                    {action}
                </TooltipContent>
            </Tooltip>
        </div>
    );
};
