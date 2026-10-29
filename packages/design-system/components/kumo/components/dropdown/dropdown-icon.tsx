import type { Icon } from "@phosphor-icons/react";
import * as React from "react";

type DropdownMenuIcon = Icon | React.ReactNode;

function renderDropdownMenuIcon(icon?: DropdownMenuIcon) {
    if (!icon) return null;
    if (React.isValidElement(icon)) return icon;

    const IconComponent = icon as React.ComponentType<Record<string, unknown>>;

    return <IconComponent className="mr-2 h-4 w-4" />;
}

export { type DropdownMenuIcon, renderDropdownMenuIcon };
