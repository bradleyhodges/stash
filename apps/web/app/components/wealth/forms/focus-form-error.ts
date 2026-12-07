import type { useAppForm } from "./form-state";

/**
 * Reveals the first invalid field's enclosing tabs before moving focus to it.
 *
 * @param form - The form and its registered inputs.
 * @param selectTab - Selects a form-managed tab when needed.
 */
export const focusFormError = (
    form: ReturnType<typeof useAppForm>,
    selectTab?: (value: string) => void,
): void => {
    const name = [...form.fields.keys()].find(
        (key) => form.methods.getFieldState(key).invalid,
    );
    const node = name ? form.fields.get(name)?.node : null;
    node?.dispatchEvent(new Event("invalid", { cancelable: true }));
    const tab = node?.closest("[data-form-tab]")?.getAttribute("data-form-tab");
    if (tab) selectTab?.(tab);

    // Collect nested tab triggers so panels can be opened from the outside in
    const triggers: HTMLElement[] = [];
    let panel = node?.closest('[role="tabpanel"]');
    while (panel) {
        const id = panel.getAttribute("aria-labelledby");
        const trigger = id ? document.getElementById(id) : null;
        if (trigger) triggers.unshift(trigger);
        panel = panel.parentElement?.closest('[role="tabpanel"]');
    }
    for (const trigger of triggers) trigger.click();

    // Wait for the panels to become visible before focusing the field
    requestAnimationFrame(() => node?.focus());
};
