"use client";
import {
    ColorPicker,
    ColorPickerContent,
    ColorPickerSwatch,
    ColorPickerSwatches,
    ColorPickerTrigger,
} from "@repo/design-system/components/color-picker";
import { Field, FieldLabel } from "@repo/design-system/components/ui/field";
import { IconColorSwatch } from "@tabler/icons-react";
import { useId } from "react";

const DEFAULT_COLORS = [
    { value: "#ef4444", label: "Red" },
    { value: "#f97316", label: "Orange" },
    { value: "#eab308", label: "Yellow" },
    { value: "#22c55e", label: "Green" },
    { value: "#14b8a6", label: "Teal" },
    { value: "#3b82f6", label: "Blue" },
    { value: "#8b5cf6", label: "Violet" },
    { value: "#ec4899", label: "Pink" },
    { value: "#64748b", label: "Slate" },
];

export const CategoryColorPicker = ({
    name,
    value,
    onValueChange,
}: {
    name: string;
    value: string | null;
    onValueChange: (value: string | null) => void;
}) => {
    const id = useId();
    const custom =
        !!value && !DEFAULT_COLORS.some((preset) => preset.value === value);
    // const ink = color ? getForegroundColor(color) : null;

    return (
        <Field>
            <FieldLabel id={`${id}-label`}>Colour</FieldLabel>

            <ColorPicker
                value={value}
                onValueChange={onValueChange}
                id={id}
                name={name}
            >
                <div className="flex items-center gap-3">
                    <ColorPickerSwatches
                        colors={DEFAULT_COLORS}
                        shape="circle"
                        aria-labelledby={`${id}-label`}
                        className="flex-1"
                    />

                    {/* The plus opens the full picker; once a custom color is
                    set, it shows that color instead. */}
                    <ColorPickerTrigger
                        size="icon-sm"
                        aria-label="Custom color"
                    >
                        {custom ? (
                            <ColorPickerSwatch
                                shape="circle"
                                className="cursor-pointer"
                            />
                        ) : (
                            <IconColorSwatch aria-hidden="true" />
                        )}
                    </ColorPickerTrigger>

                    <ColorPickerContent align="end" />
                </div>
            </ColorPicker>
        </Field>
    );
};
