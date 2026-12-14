import type { ReactElement } from "react";
import { Metrics } from "../wealth/shared/metrics";
import { RecordList, RecordListItem } from "../wealth/shared/record-list";

const SAMPLE_METRICS = [
    {
        label: "Current balance",
        value: "$12,345",
        detail: "Across all accounts",
    },
    { label: "This month", value: "$1,234", detail: "Month to date" },
    {
        label: "Last updated",
        value: "Today",
        detail: "Latest available records",
    },
];

const SAMPLE_ROWS = [
    "Everyday account",
    "Household expenses",
    "Savings account",
    "Scheduled payment",
];

/** Lay out the same metric strip and responsive records used by financial workspaces. */
export const WorkspaceSample = (): ReactElement => (
    <div className="space-y-6">
        <Metrics items={SAMPLE_METRICS} />

        <RecordsSample />
    </div>
);

/** Lists inside tabs and panels already have their own heading and summary. */
export const RecordsSample = (): ReactElement => (
    <RecordList
        label="Records"
        headings={["Record", "Balance"]}
        columns="1fr auto"
        actions={false}
    >
        {SAMPLE_ROWS.map((name) => (
            <RecordListItem key={name}>
                <div>
                    <p className="font-medium">{name}</p>

                    <p className="text-sm text-kumo-subtle">Latest activity</p>
                </div>

                <span className="tabular-nums">$1,234.56</span>
            </RecordListItem>
        ))}
    </RecordList>
);
