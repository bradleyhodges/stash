import { fromPublicId, toPublicId } from "@repo/database/records/identifiers";
import type { notificationCommand } from "@repo/notifications/schemas";
import type {
    AdminSettingsState,
    UserNotificationState,
} from "@repo/notifications/store";
import type { z } from "zod/v4";

type NotificationCommand = z.infer<typeof notificationCommand>;

/** Device operations accept public IDs; authenticated ownership stays in the store. */
export function privateNotificationCommand(
    value: NotificationCommand,
): NotificationCommand {
    return value.action === "unsubscribe"
        ? { ...value, id: fromPublicId("device", value.id) }
        : value;
}
export function publicNotificationCommand(
    value: NotificationCommand,
): NotificationCommand {
    return value.action === "unsubscribe"
        ? { ...value, id: toPublicId("device", value.id) }
        : value;
}

export function publicNotificationSettings(
    value: UserNotificationState,
): UserNotificationState {
    return {
        ...value,
        devices:
            value.devices?.map((device) => ({
                ...device,
                id: toPublicId("device", device.id),
            })) ?? null,
        history:
            value.history?.map((delivery) => ({
                ...delivery,
                id: toPublicId("notification", delivery.id),
            })) ?? null,
    };
}

/** Auth user IDs are intentionally preserved; the worker singleton has no public identity. */
export function publicAdminSettings(
    value: AdminSettingsState,
): AdminSettingsState {
    return {
        ...value,
        history:
            value.history?.map((delivery) => ({
                ...delivery,
                id: toPublicId("notification", delivery.id),
            })) ?? null,
        audit:
            value.audit?.map((entry) => ({
                ...entry,
                id: toPublicId("audit", entry.id),
            })) ?? null,
        job: value.job
            ? {
                  failures: value.job.failures,
                  last_finished_at: value.job.last_finished_at,
                  last_started_at: value.job.last_started_at,
                  processed: value.job.processed,
                  status: value.job.status,
              }
            : null,
    };
}
