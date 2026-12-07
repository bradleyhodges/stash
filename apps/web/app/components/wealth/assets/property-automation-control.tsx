import { Checkbox } from "@repo/design-system/components/checkbox";
import { Label } from "@repo/design-system/components/label";
import type { JSX } from "react";

/** Explain the saved monthly setting while keeping opt-out available after Pro access ends. */
export const PropertyAutomationControl = ({
    country,
    pro,
    reference,
    automatic,
    onAutomaticChange,
}: {
    country: string;
    pro: boolean;
    reference: string;
    automatic: boolean;
    onAutomaticChange: (checked: boolean) => void;
}): JSX.Element => {
    const canEnable = pro && country === "AU" && Boolean(reference);

    return (
        <>
            <input
                type="hidden"
                name="realestatePropertyId"
                value={reference}
            />

            <input
                type="hidden"
                name="automaticValuation"
                value={String(automatic)}
            />

            <div className="space-y-2">
                <div className="flex min-h-11 items-center">
                    <Label htmlFor="automaticValuation">
                        Update value monthly
                    </Label>

                    <Checkbox
                        aria-label="Update value monthly"
                        className="after:-inset-x-3.5! after:-inset-y-3.5!"
                        checked={automatic}
                        disabled={!automatic && !canEnable}
                        onCheckedChange={onAutomaticChange}
                    />
                </div>

                <p className="text-sm text-pretty text-kumo-subtle">
                    After saving, Stash uses the realestate.com.au midpoint
                    estimate to replace the current value each month. Stash
                    converts AUD estimates into the property's currency when
                    needed.
                </p>

                {reference ? (
                    <p className="text-sm wrap-break-word text-kumo-subtle">
                        Linked reference: {reference}.{" "}
                        {automatic
                            ? "Monthly updates are on."
                            : "Monthly updates are off; your saved value stays unchanged."}
                    </p>
                ) : (
                    <p className="text-sm text-kumo-subtle">
                        Select an Australian search result to link this
                        property.
                    </p>
                )}

                {!pro && automatic && (
                    <p className="text-sm text-kumo-subtle">
                        Monthly checks need an active Pro subscription. You can
                        turn them off at any time.
                    </p>
                )}
            </div>
        </>
    );
};
