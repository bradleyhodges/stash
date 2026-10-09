"use client";
import { calendarParts, priorMonth } from "@repo/notifications/digest";
import { useState } from "react";
import { FormGrid, SelectField } from "@/app/components/wealth/form";
import {
    Section,
    TextLink,
    Workspace,
} from "@/app/components/wealth/workspace";
export default function Page() {
    const latest = priorMonth(
        calendarParts(new Date(), "Australia/Perth").date,
    ).slice(0, 7);
    const [month, setMonth] = useState(latest);
    return (
        <Workspace
            refined
            title="Your monthly digest"
            description="A preview with your saved data. Nothing is sent."
            actions={
                <TextLink href="/settings/notifications">
                    Notification preferences
                </TextLink>
            }
        >
            <Section
                title="Preview a completed month"
                help="The digest keeps the highlights short and links back to Stash for details. Only completed months can be previewed."
            >
                <div className="max-w-md">
                    <FormGrid>
                        <SelectField
                            label="Month"
                            value={month.slice(5)}
                            onValueChange={(value) =>
                                setMonth(`${month.slice(0, 4)}-${value}`)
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
                                        {new Intl.DateTimeFormat("en-AU", {
                                            month: "long",
                                            timeZone: "UTC",
                                        }).format(
                                            new Date(Date.UTC(2000, index, 1)),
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
                                setMonth(next > latest ? latest : next);
                            }}
                        >
                            {Array.from(
                                { length: Number(latest.slice(0, 4)) - 1999 },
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
            </Section>
            <iframe
                title={`Monthly digest for ${month}`}
                src={`/api/notifications/digest?month=${month}-01`}
                sandbox=""
                className="mx-auto h-[1500px] w-full max-w-3xl rounded-xl border border-kumo-line bg-white"
            />
        </Workspace>
    );
}
