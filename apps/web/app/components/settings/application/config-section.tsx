import { Button } from "@repo/design-system/components/kumo/components/button";
import { FormGrid } from "../../wealth/forms/form-layout";
import {
    Section,
    SectionContent,
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "../../wealth/shared/section";
import { ConfigField, type ConfigFieldProps } from "./config-field";
import type { ConfigSectionDefinition } from "./config-sections";
import { VersionStatus } from "./version-status";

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
            <div className="flex flex-col gap-1">
                <h1 className="flex items-center gap-2.5 font-bold text-xl! leading-tight tracking-tight sm:text-[1.3rem]!">
                    {section.title}
                </h1>

                <p className="max-w-3xl text-base text-kumo-subtle leading-5 dark:text-kumo-subtle">
                    {section.description}
                </p>
            </div>

            <section>
                <ul className="mt-6 divide-y divide-gray-100 border-gray-200 border-t text-sm/6 dark:divide-white/5 dark:border-white/5">
                    {section.fields.map((definition) => (
                        <ConfigField
                            key={definition.key}
                            definition={definition}
                            orientation="horizontal"
                            {...fields}
                        />
                    ))}

                    {section.fields.some(
                        (field) => field.key === "is_version_check_enabled",
                    ) && (
                        <VersionStatus
                            enabled={state.values.is_version_check_enabled}
                        />
                    )}

                    {section.pushKeys && (
                        <div className="space-y-2">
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
                        </div>
                    )}
                </ul>
            </section>
        </>
    );
}
