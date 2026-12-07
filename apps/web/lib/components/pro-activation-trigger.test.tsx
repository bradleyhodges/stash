import { Button } from "@repo/design-system/components/kumo/components/button";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { ProActivation } from "@/app/components/settings/application/pro/activation";

vi.mock("@/lib/setup/use-secure-origin", () => ({
    useSecureOrigin: () => true,
}));

it.each([false, true])(
    "keeps the activation trigger in sync with the dialog (custom trigger: %s)",
    async (customTrigger) => {
        const container = document.createElement("div");
        document.body.append(container);
        const root = createRoot(container);
        const trigger = customTrigger ? (
            <Button>Change product key</Button>
        ) : undefined;

        try {
            await act(async () =>
                root.render(
                    <ProActivation
                        activate={vi.fn()}
                        busy={false}
                        configured={false}
                        trigger={trigger}
                    />,
                ),
            );
            const button = container.querySelector("button");
            if (!button) throw new Error("Missing activation trigger");

            expect(button.getAttribute("aria-expanded")).toBe("false");
            await act(async () => button.click());
            const dialog = document.querySelector('[role="dialog"][data-open]');
            expect(dialog).not.toBeNull();
            expect(button.getAttribute("aria-expanded")).toBe("true");
            expect(button.getAttribute("aria-controls")).toBe(dialog?.id);

            const close = dialog?.querySelector<HTMLButtonElement>(
                '[data-slot="dialog-close"]',
            );
            if (!close) throw new Error("Missing dialog close button");

            await act(async () => close.click());
            expect(button.getAttribute("aria-expanded")).toBe("false");
        } finally {
            await act(async () => root.unmount());
            container.remove();
        }
    },
);
