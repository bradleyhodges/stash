import { Button } from "@repo/design-system/components/button";
import { cn } from "@repo/design-system/lib/utils";
import type { ReactElement } from "react";
import { ConfigField, type ConfigFieldProps } from "./config-field";
import type { ConfigSectionDefinition } from "./config-sections";

/**
 * Renders a configuration section and derives readiness from both halves of the push key
 * pair.
 *
 * @param props - The section schema, form state and action for generating missing keys.
 */
export const ConfigSection = ({
    section,
    dirty,
    generateKeys,
    ...fields
}: Omit<ConfigFieldProps, "definition"> & {
    section: ConfigSectionDefinition;
    dirty: boolean;
    generateKeys: () => Promise<void>;
}): ReactElement => {
    const { state, busy, encryptionReady } = fields;
    const hasPrivateKey =
        state.secrets.notify_webpush_vapid_private_key.configured;
    const hasKeys =
        hasPrivateKey &&
        Boolean(state.values.notify_webpush_vapid_public_key.trim());

    return (
        <>
            <ConfigSectionHeader
                title={section.title}
                description={section.description}
            />

            <ConfigSectionContent>
                <ConfigSectionFields>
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
                                    hasPrivateKey ||
                                    state.overrides
                                        .notify_webpush_vapid_private_key ||
                                    state.overrides
                                        .notify_webpush_vapid_public_key
                                }
                                onClick={generateKeys}
                            >
                                {hasKeys
                                    ? "Keys configured"
                                    : hasPrivateKey
                                      ? "Push keys incomplete"
                                      : "Generate push keys"}
                            </Button>

                            {hasPrivateKey && !hasKeys && (
                                <p className="text-sm text-kumo-subtle">
                                    Enter the public key that matches your saved
                                    private key to preserve registered browsers.
                                </p>
                            )}

                            {dirty && (
                                <p className="text-sm text-kumo-subtle">
                                    Save or discard your changes before
                                    generating keys.
                                </p>
                            )}
                        </li>
                    )}
                </ConfigSectionFields>
            </ConfigSectionContent>
        </>
    );
};

export const ConfigSectionHeader = ({
    title,
    description,
}: {
    title: string;
    description?: string;
}): ReactElement => (
    <div className="flex min-w-0 flex-col gap-1 rounded-2xl bg-accent p-10 lg:mb-8 xl:-mx-10">
        <h1 className="flex items-center gap-2.5 text-xl! leading-tight font-bold tracking-tight sm:text-[1.3rem]!">
            {title}
        </h1>

        {description && (
            <p className="max-w-3xl text-base leading-5 text-kumo-subtle dark:text-kumo-subtle">
                {description}
            </p>
        )}
    </div>
);

export const ConfigSectionContent = ({
    children,
}: {
    children: React.ReactNode;
}): ReactElement => <section data-slot="frame-panel">{children}</section>;

export const ConfigSectionFields = ({
    children,
}: {
    children: React.ReactNode;
}): ReactElement => (
    <ul className="mt-6 divide-y divide-gray-100 text-sm/6 dark:divide-white/5 dark:border-white/5">
        {children}
    </ul>
);

export const ConfigSubsectionHeader = ({
    title,
    className,
}: {
    title: string;
    className?: string;
}): ReactElement => (
    <h2
        className={cn(
            "mt-12 mb-4 flex items-center gap-2.5 text-xl! leading-tight font-bold tracking-tight sm:text-[1.3rem]!",
            className,
        )}
    >
        {title}
    </h2>
);
