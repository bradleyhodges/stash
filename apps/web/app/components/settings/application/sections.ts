import type { Channel } from "@repo/notifications/schemas";
import type { ReactNode } from "react";

export interface ApplicationSections {
    identity: ReactNode;
    schedule: ReactNode;
    connections: ReactNode;
    providers: Record<Channel, ReactNode>;
    users: ReactNode;
    processing: ReactNode;
    deliveries: ReactNode;
    audit: ReactNode;
    accessDescription: ReactNode;
}
