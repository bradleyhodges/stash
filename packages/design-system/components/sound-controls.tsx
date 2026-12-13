"use client";

import type { SliderRootCommitEventDetails } from "@base-ui/react/slider";
import { IconVolume, IconVolume3 } from "@tabler/icons-react";
import { cn } from "cn";
import { Fragment, useId, useState } from "react";
import { setSoundEnabled, setSoundVolume } from "../sounds";
import { useSoundSettings } from "../sounds/use-sound-settings";
import { Label } from "./label";
import { Slider } from "./slider";
import { Switch } from "./switch";

type SoundControlsProps<T extends React.ElementType | undefined> = {
    as?: T;
    switchProps?: Omit<
        React.ComponentProps<typeof Switch>,
        "id" | "aria-controls"
    >;
    sliderProps?: Omit<
        React.ComponentProps<typeof Slider>,
        "id" | "aria-labelledby"
    >;
    onSoundEnabledChange: (enabled: boolean) => void;
    onSoundVolumeChange: (volume: number) => void;
    classNames?: {
        container?: string;
        switch?: {
            container?: string;
            input?: string;
            label?: string;
        };
        slider?: {
            container?: string;
            label?: {
                container?: string;
                label?: string;
                output?: string;
            };
            input?: {
                container?: string;
                slider?: string;
                icons?: {
                    volumeMin?: string;
                    volumeMax?: string;
                };
            };
        };
    };
} & React.ComponentProps<T extends React.ElementType ? T : typeof Fragment>;

export const SoundControls = <T extends React.ElementType>({
    as = "div",
    onSoundEnabledChange,
    onSoundVolumeChange,
    switchProps,
    sliderProps,
    ...props
}: SoundControlsProps<T>) => {
    const { enabled, volume } = useSoundSettings();
    const [volumeValue, setVolumeValue] = useState(volume);
    const switchId = useId();
    const sliderId = useId();

    /**
     * Handles the change event from the checkbox
     *
     * @param checked - The checked state of the checkbox
     */
    const handleSoundEnabledChange = (checked: boolean) => {
        // Prevent the default behavior of the checkbox
        setSoundEnabled(checked);

        // Call the onSoundEnabledChange callback
        onSoundEnabledChange(checked);
    };

    /**
     * Handles the change event from the range input
     *
     * @param value - The value from the range input
     */
    const handleSoundVolumeChange = (
        value: number | readonly number[],
        _eventDetails: SliderRootCommitEventDetails,
    ) => {
        // Get the volume value
        const volume = typeof value === "number" ? value : value[0];

        // Set the volume value in the state and the sound volume
        setVolumeValue(volume);
        setSoundVolume(volume / 100);

        // Call the onSoundVolumeChange callback
        onSoundVolumeChange(volume / 100);
    };

    const Component = as ?? Fragment;
    const containerProps =
        as === "div"
            ? {
                  ...props,
                  role: "group",
                  "aria-labelledby": switchId,
                  className: cn(props.classNames?.container, "space-y-4"),
              }
            : { ...props };

    return (
        <Component {...containerProps}>
            <div
                className={cn(
                    "flex items-center space-x-2",
                    props.classNames?.switch?.container,
                )}
            >
                <Switch
                    checked={enabled}
                    onCheckedChange={handleSoundEnabledChange}
                    className={props.classNames?.switch?.input}
                    {...switchProps}
                    id={switchId}
                    aria-controls={sliderId}
                />
                <Label
                    htmlFor={switchId}
                    className={props.classNames?.switch?.label}
                >
                    UI sounds
                </Label>
            </div>

            <div
                className={cn("space-y-3", props.classNames?.slider?.container)}
            >
                <div
                    className={cn(
                        "flex items-center justify-between gap-2",
                        props.classNames?.slider?.label?.container,
                    )}
                >
                    <Label
                        id={`${sliderId}-label`}
                        className={cn(
                            "leading-6",
                            props.classNames?.slider?.label?.label,
                        )}
                        htmlFor={sliderId}
                    >
                        Volume
                    </Label>

                    <output
                        htmlFor={sliderId}
                        aria-live="off"
                        className={cn(
                            "text-sm font-medium tabular-nums",
                            props.classNames?.slider?.label?.output,
                        )}
                    >
                        {volumeValue}
                    </output>
                </div>

                <div
                    className={cn(
                        "flex items-center gap-2",
                        props.classNames?.slider?.input?.container,
                    )}
                >
                    <IconVolume3
                        stroke={2}
                        aria-hidden="true"
                        className={cn(
                            "size-4 shrink-0 opacity-60",
                            props.classNames?.slider?.input?.icons?.volumeMin,
                        )}
                    />
                    <Slider
                        onValueChange={handleSoundVolumeChange}
                        value={[Math.round(volumeValue * 100)]}
                        min={0}
                        max={100}
                        step={1}
                        disabled={!enabled}
                        className={props.classNames?.slider?.input?.slider}
                        {...sliderProps}
                        id={sliderId}
                        aria-labelledby={`${sliderId}-label`}
                    />
                    <IconVolume
                        aria-hidden="true"
                        className={cn(
                            "size-4 shrink-0 opacity-60",
                            props.classNames?.slider?.input?.icons?.volumeMax,
                        )}
                    />
                </div>
            </div>
        </Component>
    );
};
