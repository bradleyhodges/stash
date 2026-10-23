import { Button } from "@repo/design-system/components/kumo/components/button";
import { ConfigField, type ConfigFieldProps } from "./config-field";
import type { ConfigSectionDefinition } from "./config-sections";

export function ConfigSection({
    section,
    dirty,
    generateKeys,
    ...fields
}: Omit<ConfigFieldProps, "definition"> & {
    section: ConfigSectionDefinition;
    dirty: boolean;
    generateKeys: () => Promise<void>;
}) {
    const { state, busy, encryptionReady } = fields;
    const hasKeys = state.secrets.notify_webpush_vapid_private_key.configured;

    return (
        <>
            <div className="flex min-w-0 flex-col gap-1 rounded-2xl bg-accent p-10 lg:mb-8 xl:-mx-10">
                <h1 className="flex items-center gap-2.5 font-bold text-xl! leading-tight tracking-tight sm:text-[1.3rem]!">
                    {section.title}
                </h1>

                <p className="max-w-3xl text-base text-kumo-subtle leading-5 dark:text-kumo-subtle">
                    {section.description}
                </p>
            </div>

            <section data-slot="frame-panel">
                <ul className="mt-6 divide-y divide-gray-100 text-sm/6 dark:divide-white/5 dark:border-white/5">
                    {section.fields.map((definition) => (
                        <ConfigField
                            key={definition.key}
                            definition={definition}
                            orientation="horizontal"
                            {...fields}
                        />
                    ))}

                    {section.pushKeys && (
                        <li className="space-y-2 py-6">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={
                                    busy ||
                                    !encryptionReady ||
                                    dirty ||
                                    hasKeys ||
                                    state.overrides
                                        .notify_webpush_vapid_private_key ||
                                    state.overrides
                                        .notify_webpush_vapid_public_key
                                }
                                onClick={generateKeys}
                            >
                                {hasKeys
                                    ? "Keys configured"
                                    : "Generate push keys"}
                            </Button>

                            {dirty && (
                                <p className="text-kumo-subtle text-sm">
                                    Save or discard your changes before
                                    generating keys.
                                </p>
                            )}
                        </li>
                    )}
                </ul>
            </section>
        </>
    );
}
