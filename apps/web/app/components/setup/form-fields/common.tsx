import { Badge } from "@repo/design-system/components/badge";
import { FieldLabel as BaseFieldLabel } from "@repo/design-system/components/field";
import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { Fragment } from "react";
import type { Control, UseFormClearErrors } from "react-hook-form";
import { InfoPopover } from "@/app/components/wealth/shared/info-popover";
import type { FormSchema } from "@/app/schemas/setup/form";

export interface CommonFieldProps {
    control: Control<FormSchema>;
    label: string;
    optional?: boolean | undefined;
    advanced?: boolean | undefined;
    help?: string | React.ReactNode | undefined;
    helpLabel?: string;
    clearErrors: UseFormClearErrors<FormSchema>;
}

export const HelpLabel = ({
    fieldLabel,
    helpLabel,
    help,
}: {
    fieldLabel: CommonFieldProps["label"];
} & Pick<CommonFieldProps, "helpLabel" | "help">): JSX.Element => (
    <Fragment key="help">
        <InfoPopover title={helpLabel ?? fieldLabel}>{help}</InfoPopover>
    </Fragment>
);

export const FieldLabel = ({
    id,
    label,
    optional,
    advanced,
    className,
    help,
    helpLabel = "Why do we need this?",
}: Omit<CommonFieldProps, "control" | "clearErrors"> &
    Omit<
        React.ComponentProps<typeof BaseFieldLabel>,
        "children"
    >): JSX.Element => (
    <div className="flex items-center gap-1" key="label">
        <BaseFieldLabel
            htmlFor={id}
            data-slot="field-label"
            className={cn(
                "flex items-center gap-0.5 text-sm font-semibold text-[#32373d] dark:text-foreground",
                className,
            )}
        >
            {label}

            {optional && (
                <Badge variant="secondary" className="text-gray-500">
                    Optional
                </Badge>
            )}

            {advanced && <Badge variant="destructive">Advanced</Badge>}

            {help && (
                <HelpLabel
                    fieldLabel={label}
                    helpLabel={helpLabel}
                    help={help}
                />
            )}
        </BaseFieldLabel>
    </div>
);
