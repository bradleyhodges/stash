import { expect, it, vi } from "vitest";

vi.mock("@repo/design-system/fonts", () => ({ fonts: "", fontVariables: "" }));

import * as wrapper0 from "@repo/design-system/components/accordion";
import * as wrapper1 from "@repo/design-system/components/alert-dialog";
import * as wrapper2 from "@repo/design-system/components/command";
import * as wrapper3 from "@repo/design-system/components/dropdown-menu";
import * as wrapper4 from "@repo/design-system/components/navigation-menu";
import * as wrapper5 from "@repo/design-system/components/popover";
import * as wrapper6 from "@repo/design-system/components/progress";
import * as wrapper7 from "@repo/design-system/components/radio-group";
import * as wrapper8 from "@repo/design-system/components/select";
import * as wrapper9 from "@repo/design-system/components/sheet";
import * as wrapper10 from "@repo/design-system/components/table";
import * as wrapper11 from "@repo/design-system/components/tabs";
import * as wrapper12 from "@repo/design-system/components/toast";
import {
    anchoredToastManager,
    createToastManager,
    toast,
    toastManager,
} from "@repo/design-system/components/toast-manager";
import * as wrapper14 from "@repo/design-system/components/toggle";
import * as wrapper13 from "@repo/design-system/components/toggle-group";
import * as base0 from "@repo/design-system/components/ui/accordion";
import * as base1 from "@repo/design-system/components/ui/alert-dialog";
import * as base2 from "@repo/design-system/components/ui/command";
import * as base3 from "@repo/design-system/components/ui/dropdown-menu";
import * as base4 from "@repo/design-system/components/ui/navigation-menu";
import * as base5 from "@repo/design-system/components/ui/popover";
import * as base6 from "@repo/design-system/components/ui/progress";
import * as base7 from "@repo/design-system/components/ui/radio-group";
import * as base8 from "@repo/design-system/components/ui/select";
import * as base9 from "@repo/design-system/components/ui/sheet";
import * as base10 from "@repo/design-system/components/ui/table";
import * as base11 from "@repo/design-system/components/ui/tabs";
import * as base12 from "@repo/design-system/components/ui/toast";
import * as base14 from "@repo/design-system/components/ui/toggle";
import * as base13 from "@repo/design-system/components/ui/toggle-group";

it("preserves the accordion wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper0;
    const base: Record<string, unknown> = base0;
    const overrides = new Set<string>(["AccordionTrigger", "AccordionContent"]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the alert-dialog wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper1;
    const base: Record<string, unknown> = base1;
    const overrides = new Set<string>([
        "AlertDialogTrigger",
        "AlertDialogAction",
    ]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the command wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper2;
    const base: Record<string, unknown> = base2;
    const overrides = new Set<string>(["CommandInput"]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the dropdown-menu wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper3;
    const base: Record<string, unknown> = base3;
    const overrides = new Set<string>([
        "DropdownMenuCheckboxItem",
        "DropdownMenuContent",
    ]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the navigation-menu wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper4;
    const base: Record<string, unknown> = base4;
    const overrides = new Set<string>([]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the popover wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper5;
    const base: Record<string, unknown> = base5;
    const overrides = new Set<string>([
        "Popover",
        "PopoverClose",
        "PopoverAnchor",
        "PopoverContent",
    ]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the progress wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper6;
    const base: Record<string, unknown> = base6;
    const overrides = new Set<string>(["Progress"]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the radio-group wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper7;
    const base: Record<string, unknown> = base7;
    const overrides = new Set<string>(["RadioGroupItem"]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the select wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper8;
    const base: Record<string, unknown> = base8;
    const overrides = new Set<string>([
        "SelectItem",
        "SelectTrigger",
        "SelectContent",
    ]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the sheet wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper9;
    const base: Record<string, unknown> = base9;
    const overrides = new Set<string>(["SheetTrigger", "SheetContent"]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the table wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper10;
    const base: Record<string, unknown> = base10;
    const overrides = new Set<string>([
        "TableHeader",
        "TableFooter",
        "TableCell",
        "TableRow",
    ]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the tabs wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper11;
    const base: Record<string, unknown> = base11;
    const overrides = new Set<string>(["TabsTrigger", "TabsList"]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the toast wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper12;
    const base: Record<string, unknown> = base12;
    const overrides = new Set<string>([
        "toastManager",
        "ToastProvider",
        "AnchoredToastProvider",
        "anchoredToastManager",
    ]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the toggle-group wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper13;
    const base: Record<string, unknown> = base13;
    const overrides = new Set<string>(["ToggleGroupItem"]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("preserves the toggle wrapper public exports and base identities", () => {
    const wrapper: Record<string, unknown> = wrapper14;
    const base: Record<string, unknown> = base14;
    const overrides = new Set<string>(["Toggle"]);
    for (const [name, value] of Object.entries(base)) {
        expect(Object.hasOwn(wrapper, name), name).toBe(true);
        if (!overrides.has(name)) expect(wrapper[name], name).toBe(value);
    }
});

it("shares toast singleton ownership across both public entry points", () => {
    expect(toastManager).toBe(toast);
    expect(wrapper12.toastManager).toBe(base12.toast);
    expect(wrapper12.toast).toBe(toast);
    expect(wrapper12.anchoredToastManager).toBe(anchoredToastManager);
    expect(base12.createToastManager).toBe(createToastManager);
    expect(anchoredToastManager).not.toBe(toast);
    expect(createToastManager()).not.toBe(toast);
});
