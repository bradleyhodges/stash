import type { ApplicationSettings } from "@repo/notifications/schemas";
import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import { NumberField } from "../../wealth/forms/number-field";
import { TimezoneSelectField } from "../../wealth/forms/select-field";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../wealth/shared/section";
import { SectionHeading } from "../shared/section-heading";
import type { ApplicationSections } from "./sections";

export function GeneralFields({
    settings,
    encryptionReady,
    onChange,
    sections,
}: {
    settings: ApplicationSettings;
    encryptionReady: boolean;
    onChange: (patch: Partial<ApplicationSettings>) => void;
    sections: Pick<
        ApplicationSections,
        "identity" | "schedule" | "connections"
    >;
}) {
    return (
        <>
            <Section>
                {sections.identity}
                <SectionContent>
                    <FormGrid>
                        <Field
                            label="Application name"
                            name="title"
                            required
                            maxLength={60}
                            value={settings.title}
                            onChange={(event) =>
                                onChange({ title: event.target.value })
                            }
                        />
                        <Field
                            label="Application URL"
                            name="applicationUrl"
                            type="url"
                            value={settings.applicationUrl}
                            onChange={(event) =>
                                onChange({ applicationUrl: event.target.value })
                            }
                            placeholder="https://stash.example.com"
                            help="Use the HTTPS origin people open in their browser, without a path. Notification links point here. This does not change the deployment’s authentication or allowed-origin settings."
                        />
                    </FormGrid>
                </SectionContent>
            </Section>

            <Section>
                <SectionHeader>
                    <SectionHeading
                        label="Encryption keys"
                        explanation="The notification encryption key protects saved provider credentials. Key values are never shown here."
                    >
                        Encryption keys
                    </SectionHeading>
                </SectionHeader>

                <SectionContent>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                            <p className="font-medium text-sm">
                                Provider credential encryption
                            </p>
                            <p className="text-kumo-subtle text-sm">
                                {encryptionReady
                                    ? "The notification encryption key is configured."
                                    : "Configure the notification encryption key on the server before saving provider credentials."}
                            </p>
                        </div>
                        <span className="rounded-md border border-kumo-line bg-background px-2 py-1 text-sm">
                            {encryptionReady ? "Ready" : "Setup required"}
                        </span>
                    </div>
                </SectionContent>
            </Section>

            <Section>
                {sections.schedule}

                <SectionContent>
                    <FormGrid>
                        <TimezoneSelectField
                            label="Default delivery time zone"
                            name="timezone"
                            value={settings.timezone}
                            onValueChange={(value) =>
                                onChange({ timezone: value })
                            }
                        />

                        <NumberField
                            decimals={0}
                            label="Day of the month"
                            name="digestDay"
                            min={1}
                            max={28}
                            value={settings.digestDay}
                            onInput={(event) =>
                                onChange({
                                    digestDay: Number(
                                        event.currentTarget.value.replaceAll(
                                            ",",
                                            "",
                                        ),
                                    ),
                                })
                            }
                            help="Day 2 leaves time for month-end bank transactions to settle. Late data may still change totals. The job catches up later in the same month if the selected day is missed."
                        />
                        <NumberField
                            decimals={0}
                            label="Delivery hour (0–23)"
                            name="digestHour"
                            min={0}
                            max={23}
                            value={settings.digestHour}
                            onInput={(event) =>
                                onChange({
                                    digestHour: Number(
                                        event.currentTarget.value.replaceAll(
                                            ",",
                                            "",
                                        ),
                                    ),
                                })
                            }
                            hint="In each person’s delivery time zone; also used for daily bill and purchase alerts."
                        />
                    </FormGrid>
                </SectionContent>
            </Section>
        </>
    );
}
