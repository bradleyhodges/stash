import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";

import type { KumoDropdownVariant } from "./dropdown.variants";
import { DropdownMenuCheckboxItem } from "./dropdown-checkbox-item";
import { DropdownMenuContent } from "./dropdown-content";
import { DropdownMenuItem } from "./dropdown-item";
import { DropdownMenuLabel } from "./dropdown-label";
import { DropdownMenuLinkItem } from "./dropdown-link-item";
import { DropdownMenuRadioItem } from "./dropdown-radio-item";
import { DropdownMenuRadioItemIndicator } from "./dropdown-radio-item-indicator";
import { DropdownMenuSeparator } from "./dropdown-separator";
import { DropdownMenuShortcut } from "./dropdown-shortcut";
import { DropdownMenuSubTrigger } from "./dropdown-sub-trigger";
import { DropdownMenuTrigger } from "./dropdown-trigger";

export interface KumoDropdownVariantsProps {
    /**
     * Visual style of the dropdown item.
     * - `"default"` - Standard item appearance
     * - `"danger"` - Destructive action with red text
     * @default "default"
     */
    variant?: KumoDropdownVariant;
}

/**
 * DropdownMenu - accessible dropdown menu anchored to a trigger.
 *
 * Compound component: `DropdownMenu` (Root), `.Trigger`, `.Content`, `.Item`,
 * `.LinkItem`, `.CheckboxItem`, `.RadioGroup`, `.RadioItem`, `.RadioItemIndicator`,
 * `.Sub`, `.SubTrigger`, `.SubContent`, `.Label`, `.Separator`, `.Shortcut`, `.Group`.
 *
 * Built on `@base-ui/react/menu`.
 *
 * @example
 * ```tsx
 * <DropdownMenu>
 *   <DropdownMenu.Trigger>
 *     <Button>Actions</Button>
 *   </DropdownMenu.Trigger>
 *   <DropdownMenu.Content>
 *     <DropdownMenu.Item>Edit</DropdownMenu.Item>
 *     <DropdownMenu.Item icon={CopyIcon}>Duplicate</DropdownMenu.Item>
 *     <DropdownMenu.LinkItem href="/settings" icon={GearIcon}>Settings</DropdownMenu.LinkItem>
 *     <DropdownMenu.Separator />
 *     <DropdownMenu.Item variant="danger">Delete</DropdownMenu.Item>
 *   </DropdownMenu.Content>
 * </DropdownMenu>
 * ```
 *
 * @see https://base-ui.com/react/components/menu
 */
type DropdownMenuComponent = typeof DropdownMenuPrimitive.Root & {
    Trigger: typeof DropdownMenuTrigger;
    Portal: typeof DropdownMenuPrimitive.Portal;
    Sub: typeof DropdownMenuPrimitive.SubmenuRoot;
    SubTrigger: typeof DropdownMenuSubTrigger;
    SubContent: typeof DropdownMenuContent;
    Content: typeof DropdownMenuContent;
    Item: typeof DropdownMenuItem;
    LinkItem: typeof DropdownMenuLinkItem;
    CheckboxItem: typeof DropdownMenuCheckboxItem;
    RadioGroup: typeof DropdownMenuPrimitive.RadioGroup;
    RadioItem: typeof DropdownMenuRadioItem;
    RadioItemIndicator: typeof DropdownMenuRadioItemIndicator;
    Label: typeof DropdownMenuLabel;
    Separator: typeof DropdownMenuSeparator;
    Shortcut: typeof DropdownMenuShortcut;
    Group: typeof DropdownMenuPrimitive.Group;
};

const DropdownMenu = Object.assign(DropdownMenuPrimitive.Root, {
    Trigger: DropdownMenuTrigger,
    Portal: DropdownMenuPrimitive.Portal,
    Sub: DropdownMenuPrimitive.SubmenuRoot,
    SubTrigger: DropdownMenuSubTrigger,
    SubContent: DropdownMenuContent,
    Content: DropdownMenuContent,
    Item: DropdownMenuItem,
    LinkItem: DropdownMenuLinkItem,
    CheckboxItem: DropdownMenuCheckboxItem,
    RadioGroup: DropdownMenuPrimitive.RadioGroup,
    RadioItem: DropdownMenuRadioItem,
    RadioItemIndicator: DropdownMenuRadioItemIndicator,
    Label: DropdownMenuLabel,
    Separator: DropdownMenuSeparator,
    Shortcut: DropdownMenuShortcut,
    Group: DropdownMenuPrimitive.Group,
}) as DropdownMenuComponent;

export { DropdownMenu };
