import { Button } from "@repo/design-system/components/button";
import { IconDeviceFloppy } from "@tabler/icons-react";
import type { JSX } from "react";
import type { FireScenarioState } from "./use-scenario";

export const FireActions = ({
    state,
}: {
    state: FireScenarioState;
}): JSX.Element => {
    const {
        data,
        pending,
        result,
        setSettings,
        setCashFlowSource,
        setSaveMessage,
        save,
        hasSavedSettings,
        currency,
    } = state;

    return (
        <div className="flex flex-wrap gap-2">
            <Button
                variant="secondary"
                disabled={!hasSavedSettings || pending}
                onClick={() => {
                    if (data && hasSavedSettings) {
                        setSettings({ ...data.planning, currency });
                        setCashFlowSource("manual");
                        setSaveMessage("Saved assumptions loaded.");
                    }
                }}
            >
                Load saved assumptions
            </Button>

            <Button
                variant="primary"
                disabled={!result || pending || !data}
                loading={pending}
                icon={<IconDeviceFloppy className="size-4" />}
                onClick={() => void save()}
            >
                Save assumptions
            </Button>
        </div>
    );
};
