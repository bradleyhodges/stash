import { Button } from "@repo/design-system/components/kumo/components/button";
import { Timestamp } from "@repo/design-system/components/time";
import type { UserNotificationState } from "@repo/notifications/store";
import type { ReactElement } from "react";
import type { usePushDevices } from "./use-devices";

export const PushDevices = ({
    devices,
    enabled,
    busy,
    push,
}: {
    devices: UserNotificationState["devices"];
    enabled: boolean;
    busy: boolean;
    push: ReturnType<typeof usePushDevices>;
}): ReactElement => {
    return (
        <div className="space-y-3">
            <p className="text-sm text-kumo-subtle">
                Register each browser where you want notifications. On iPhone
                and iPad, open Stash from your Home Screen. Permission is
                requested only when you press the button.
            </p>

            <Button
                type="button"
                variant="secondary"
                disabled={!enabled || busy}
                onClick={push.add}
            >
                {devices?.some((device) =>
                    push.currentHashes.has(device.endpoint_hash),
                )
                    ? "Update this browser"
                    : "Enable on this browser"}
            </Button>

            <div className="divide-y divide-kumo-line">
                {devices?.map((device) => (
                    <div
                        key={device.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                        <div className="text-sm">
                            {device.label}

                            {push.currentHashes.has(device.endpoint_hash) && (
                                <span className="ml-2 text-sm text-primary">
                                    This browser
                                </span>
                            )}

                            <p className="mt-1 text-sm text-kumo-subtle">
                                Added{" "}
                                <Timestamp
                                    value={device.created_at}
                                    preset="date"
                                />
                            </p>
                        </div>

                        <Button
                            type="button"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => push.remove(device)}
                        >
                            Remove device
                        </Button>
                    </div>
                ))}
            </div>
        </div>
    );
};
