import { wireSchema } from "@repo/database/records/wire/schema";
import { notificationCommand as internalNotificationCommand } from "@repo/notifications/schemas";
import {
    privateNotificationCommand,
    publicNotificationCommand,
} from "./identifiers";

export { adminCommand } from "@repo/notifications/schemas";

export const notificationCommand = wireSchema(
    internalNotificationCommand,
    privateNotificationCommand,
    publicNotificationCommand,
);
