"use client";

import { LinkButton } from "@repo/design-system/components/kumo/components/button";
import { IconCalendarDue } from "@tabler/icons-react";

/** A direct path to real scheduled bills, without an empty notification feed. */
export const HeaderNotifications = () => (
    <LinkButton
        href="/bills"
        variant="ghost"
        shape="circle"
        aria-label="Open bills calendar"
    >
        <IconCalendarDue stroke={2} className="size-5" aria-hidden="true" />
    </LinkButton>
);
