import { IconRadar } from "@/app/components/svg/icon-radar";
import type { Insight } from "@/lib/wealth/overview";
import { InfoPopover } from "../../shared/info-popover";
import { PanelSkeleton } from "../panel-state";
import { InsightsList } from "./list";

/**
 * Lists the few observations that most deserve attention.
 *
 * @param props.insights - Prioritised insights; null while sources load.
 */
export const InsightsPanel = ({ insights }: { insights: Insight[] | null }) => {
    return (
        <section className="border-2 border-accent bg-accent rounded-xl w-full">
            <div className="flex items-center gap-0.5 px-5 py-2.5 flex-row justify-between">
                <h2 className="text-[15px]! font-bold">Worth a look</h2>
                <InfoPopover title="Worth a look">
                    Observations drawn from your saved balances, bank activity,
                    plan and goals. They describe what the records show; they
                    are not financial advice. Items needing attention are listed
                    first.
                </InfoPopover>
            </div>

            <div className="flex-1 rounded-xl bg-white">
                {insights === null ? (
                    <PanelSkeleton
                        label="Looking for insights"
                        rows={4}
                        className="p-4 sm:p-5"
                    />
                ) : insights.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-1.5 py-7 px-8 text-center">
                        <IconRadar className="size-8" aria-hidden="true" />

                        <p className="font-medium text-base mt-1.5">
                            Nothing stands out right now
                        </p>

                        <p className="max-w-xs text-xs leading-4 text-kumo-subtle">
                            When spending, bills, goals or balances change in a
                            way worth knowing about, we'll let you know here.
                        </p>
                    </div>
                ) : (
                    <InsightsList insights={insights} />
                )}
            </div>
        </section>
    );
};
