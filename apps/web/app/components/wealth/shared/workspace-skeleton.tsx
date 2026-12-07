import type { ReactElement } from "react";
import { Skeleton } from "skullet/react";
import { Metrics } from "./metrics";
import { RecordList, RecordListItem } from "./record-list";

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
export const WorkspaceSample = ({
    compact = false,
}: {
    compact?: boolean;
}): ReactElement => (
    <div className={compact ? "space-y-4" : "space-y-6"}>
        <Metrics items={SAMPLE_METRICS} />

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

                        <p className="text-sm text-kumo-subtle">
                            Latest activity
                        </p>
                    </div>

                    <span className="tabular-nums">$1,234.56</span>
                </RecordListItem>
            ))}
        </RecordList>
    </div>
);

/** Announce one loading state while Skullet measures the inert sample at the current viewport. */
export const WorkspaceSkeleton = (): ReactElement => (
    <div role="status" aria-label="Loading financial information">
        <Skeleton loading label="Loading your financial information…">
            <WorkspaceSample />
        </Skeleton>
    </div>
);
