import dayjs from "@repo/dayjs";
import { IconCalendarWeek } from "@tabler/icons-react";
import Image from "next/image";
import HeroImage from "@/app/assets/img/art/budget-overview-bg.png";
import { money } from "@/lib/wealth/format";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../../../shared/help-callout";
import { SectionTitle } from "../../../shared/section";
import { BudgetOverviewHeroProgressBar } from "./progress";

export const BudgetOverviewHero = ({
    amountLeft,
    spent,
    budgeted,
    currency,
    remainingDays,
    asOfDate,
}: {
    amountLeft: number;
    spent: number;
    budgeted: number;
    currency: string;
    remainingDays: number;
    asOfDate: string;
}) => {
    const percentSpent = Math.round((spent / budgeted) * 100);

    return (
        <div className="h-62.5 overflow-hidden rounded-xl border border-kumo-line bg-white">
            <div className="relative min-h-40 w-full overflow-hidden">
                <Image
                    src={HeroImage}
                    alt="Budget Overview"
                    fill
                    className="absolute inset-0 z-0 object-cover"
                />

                <div className="relative z-10 flex flex-col p-6">
                    <div className="flex items-center gap-1">
                        <SectionTitle className="text-[15px]! text-[#131d30]">
                            Expenses remaining this month
                        </SectionTitle>

                        <HelpCallout>
                            <HelpCalloutTrigger
                                aria-label="About Your monthly balance"
                                className="-mt-3.75 text-[#718198]"
                            />

                            <HelpCalloutContent>
                                <HelpCalloutHeader>
                                    <HelpCalloutTitle>
                                        Your monthly balance
                                    </HelpCalloutTitle>

                                    <HelpCalloutClose />
                                </HelpCalloutHeader>

                                <HelpCalloutDescription>
                                    Your spending budget less recorded expenses.
                                    Upcoming bills still have to come out of
                                    this amount. It is separate from savings and
                                    unallocated income.
                                </HelpCalloutDescription>
                            </HelpCalloutContent>
                        </HelpCallout>
                    </div>

                    <div className="flex flex-col gap-3">
                        <p className="mt-2 font-flex text-[clamp(2rem,3.65vw,2.7rem)] font-[630] tracking-tight">
                            {money(amountLeft, currency)}
                        </p>

                        <div className="flex flex-row items-center gap-1.5 font-semibold tracking-tight text-[#334d70]">
                            <IconCalendarWeek stroke={2} className="size-4" />
                            <span className="text-xs">
                                {remainingDays} days left in{" "}
                                {dayjs().format("MMMM")}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            <div className="border-t border-kumo-line p-4 px-6 pt-3.5 pb-4 text-sm text-zinc-600">
                <div className="flex items-center justify-between gap-2">
                    <span>
                        <b className="font-flex text-base text-neutral-900">
                            {money(spent, currency)}
                        </b>{" "}
                        spent
                    </span>
                    <span>
                        <b className="font-flex text-base text-neutral-900">
                            {money(budgeted, currency)}
                        </b>{" "}
                        budgeted
                    </span>
                </div>

                <BudgetOverviewHeroProgressBar value={percentSpent} />

                <div className="between muted flex items-center justify-between gap-2 text-xs">
                    <span>{percentSpent}% of budget spent</span>
                    <span>As at {dayjs(asOfDate).format("D MMMM")}</span>
                </div>
            </div>
        </div>
    );
};
