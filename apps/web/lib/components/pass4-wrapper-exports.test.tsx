import * as wrapper12 from "@repo/design-system/components/toast";
import {
    anchoredToastManager,
    createToastManager,
    toast,
    toastManager,
} from "@repo/design-system/components/toast-manager";
import * as base12 from "@repo/design-system/components/ui/toast";
import { expect, it } from "vitest";

it("shares toast singleton ownership across both public entry points", () => {
    expect(toastManager).toBe(toast);
    expect(wrapper12.toastManager).toBe(base12.toast);
    expect(wrapper12.toast).toBe(toast);
    expect(wrapper12.anchoredToastManager).toBe(anchoredToastManager);
    expect(base12.createToastManager).toBe(createToastManager);
    expect(anchoredToastManager).not.toBe(toast);
    expect(createToastManager()).not.toBe(toast);
});
