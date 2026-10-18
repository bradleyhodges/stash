import type { useAppForm } from "./form-state";

export function focusFormError(
    form: ReturnType<typeof useAppForm>,
    selectTab?: (value: string) => void,
) {
    const name = [...form.fields.keys()].find(
        (key) => form.methods.getFieldState(key).invalid,
    );
    const node = name ? form.fields.get(name)?.node : null;
    node?.dispatchEvent(new Event("invalid", { cancelable: true }));
    const tab = node?.closest("[data-form-tab]")?.getAttribute("data-form-tab");
    if (tab) selectTab?.(tab);
    const triggers: HTMLElement[] = [];
    let panel = node?.closest('[role="tabpanel"]');
    while (panel) {
        const id = panel.getAttribute("aria-labelledby");
        const trigger = id ? document.getElementById(id) : null;
        if (trigger) triggers.unshift(trigger);
        panel = panel.parentElement?.closest('[role="tabpanel"]');
    }
    for (const trigger of triggers) trigger.click();
    requestAnimationFrame(() => node?.focus());
}
