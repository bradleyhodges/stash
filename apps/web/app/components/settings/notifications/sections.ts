import type { Channel } from "@repo/notifications/schemas";
import type { ReactNode } from "react";

export interface NotificationSections {
    channels: Record<Channel, ReactNode>;
    timing: ReactNode;
    history: ReactNode;
    digestPreview: ReactNode;
}
