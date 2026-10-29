import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconDeviceFloppy } from "@tabler/icons-react";

import type { FireScenarioState } from "./use-scenario";

export function FireActions({ state }: { state: FireScenarioState }) {
    const {
        data,
        pending,
        result,
        setSettings,
        setCashFlowSource,
        setSaveMessage,
        save,
    } = state;

    return (
        <div className="flex flex-wrap gap-2">
            <Button
                variant="secondary"
                disabled={!data || pending}
                onClick={() => {
                    if (data) {
                        setSettings(data.planning);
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
}
