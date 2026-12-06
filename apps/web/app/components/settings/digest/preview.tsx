"use client";

import { type ReactElement, type ReactNode, useState } from "react";
import { FormGrid } from "../../wealth/forms/form-layout";
import { SelectField } from "../../wealth/forms/select-field";
import { Section, SectionContent } from "../../wealth/shared/section";

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-AU", {
    month: "long",
    timeZone: "UTC",
});

/** Follow the latest completed reporting period until the reader chooses a specific month. */
export const DigestPreview = ({
    latest,
    heading,
}: {
    latest: string;
    heading: ReactNode;
}): ReactElement => {
    const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
    const month =
        selectedMonth !== null && selectedMonth <= latest
            ? selectedMonth
            : latest;

    return (
        <>
            <Section>
                {heading}

                <SectionContent>
                    <div className="max-w-md">
                        <FormGrid>
                            <SelectField
                                label="Month"
                                value={month.slice(5)}
                                onValueChange={(value) =>
                                    setSelectedMonth(
                                        `${month.slice(0, 4)}-${value}`,
                                    )
                                }
                            >
                                {Array.from({ length: 12 }, (_, index) => {
                                    const value = String(index + 1).padStart(
                                        2,
                                        "0",
                                    );

                                    return (
                                        <option
                                            key={value}
                                            value={value}
                                            disabled={
                                                `${month.slice(0, 4)}-${value}` >
                                                latest
                                            }
                                        >
                                            {MONTH_FORMATTER.format(
                                                new Date(
                                                    Date.UTC(2000, index, 1),
                                                ),
                                            )}
                                        </option>
                                    );
                                })}
                            </SelectField>

                            <SelectField
                                label="Year"
                                value={month.slice(0, 4)}
                                onValueChange={(value) => {
                                    const next = `${value}-${month.slice(5)}`;
                                    setSelectedMonth(
                                        next > latest ? latest : next,
                                    );
                                }}
                            >
                                {Array.from(
                                    {
                                        length:
                                            Number(latest.slice(0, 4)) - 1999,
                                    },
                                    (_, index) =>
                                        Number(latest.slice(0, 4)) - index,
                                ).map((year) => (
                                    <option key={year} value={year}>
                                        {year}
                                    </option>
                                ))}
                            </SelectField>
                        </FormGrid>
                    </div>
                </SectionContent>
            </Section>

            <iframe
                title={`Monthly digest for ${month}`}
                src={`/api/notifications/digest?month=${month}-01`}
                sandbox=""
                className="mx-auto h-375 w-full max-w-3xl rounded-xl border border-kumo-line bg-white"
            />
        </>
    );
};
