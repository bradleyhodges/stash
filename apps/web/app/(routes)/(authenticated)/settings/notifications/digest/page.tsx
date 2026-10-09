"use client";
import { calendarParts, priorMonth } from "@repo/notifications/digest";
import { useState } from "react";
import { Field } from "@/app/components/wealth/form";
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
                description="The digest keeps the highlights short and links back to Stash for details."
            >
                <div className="max-w-xs">
                    <Field
                        label="Month"
                        type="month"
                        min="2000-01"
                        max={latest}
                        value={month}
                        onChange={(e) => {
                            if (
                                /^20\d\d-(0[1-9]|1[0-2])$/.test(
                                    e.target.value,
                                ) &&
                                e.target.value <= latest
                            )
                                setMonth(e.target.value);
                        }}
                    />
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
