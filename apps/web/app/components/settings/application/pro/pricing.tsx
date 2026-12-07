import { LinkButton } from "@repo/design-system/components/kumo/components/button";
import { IconArrowUpRight } from "@tabler/icons-react";
import { type ReactElement, useId, useState } from "react";
import { money } from "@/lib/wealth/format";

const REGISTER_URL = "https://usestash.net/auth/register";

// Match the public Australian catalogue in stash-pro/apps/www/app/config/marketing.ts
const PLAN = {
    currency: "AUD",
    monthly: 5,
    yearly: 48,
    instances: 2,
    trialDays: 7,
} as const;

const SAVING = Math.round(100 * (1 - PLAN.yearly / (12 * PLAN.monthly)));

type Period = "monthly" | "yearly";

/**
 * Compares equivalent monthly costs alongside the amount actually billed.
 * Registration has no period parameter, so checkout owns the final selection.
 */
export const Pricing = (): ReactElement => {
    const group = useId();
    const [period, setPeriod] = useState<Period>("yearly");

    // Preserve fractional amounts if the catalogue stops using whole dollars
    const charge = PLAN[period];
    const monthly = period === "yearly" ? charge / 12 : charge;

    return (
        <div className="space-y-4">
            <fieldset className="bg-kumo-tint grid min-w-0 grid-cols-[2fr_3fr] rounded-lg p-1">
                <legend className="sr-only">Compare billing periods</legend>

                {(["monthly", "yearly"] as const).map((option: Period) => (
                    <label
                        key={option}
                        className="text-muted-foreground has-checked:bg-kumo-control has-checked:text-kumo-link has-focus-visible:outline-primary flex min-h-9 cursor-pointer flex-wrap items-center justify-center gap-1.5 rounded-md px-1 py-1 text-sm font-semibold has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 dark:has-focus-visible:outline-blue-300 pointer-coarse:min-h-11"
                    >
                        <input
                            className="sr-only"
                            type="radio"
                            name={group}
                            value={option}
                            checked={period === option}
                            onChange={() => setPeriod(option)}
                        />

                        {option === "monthly" ? "Monthly" : "Yearly"}

                        {option === "yearly" && SAVING > 0 && (
                            <span className="bg-primary/10 text-primary rounded-full px-2 py-1 text-xs font-medium dark:bg-blue-400/15 dark:text-blue-200">
                                Save {SAVING}%
                            </span>
                        )}
                    </label>
                ))}
            </fieldset>

            <div
                aria-live="polite"
                aria-atomic="true"
                className="space-y-1 tabular-nums"
            >
                <p className="flex flex-wrap items-baseline gap-2 font-semibold">
                    <span className="text-4xl leading-tight font-bold tracking-tight">
                        {money(
                            monthly,
                            PLAN.currency,
                            Number.isInteger(monthly),
                        )}
                    </span>

                    <span>{PLAN.currency} / month</span>
                </p>

                <p className="text-muted-foreground text-base">
                    {money(charge, PLAN.currency, Number.isInteger(charge))}{" "}
                    {PLAN.currency} billed {period} after your trial
                </p>

                <p className="text-muted-foreground text-base">
                    Includes {PLAN.instances} instances
                </p>
            </div>

            <div className="space-y-2">
                <LinkButton
                    href={REGISTER_URL}
                    external
                    variant="primary"
                    size="lg"
                    className="font-figtree bg-primary hover:bg-primary-hover w-full justify-center font-semibold"
                >
                    <span>Start {PLAN.trialDays}-day free trial</span>

                    <IconArrowUpRight className="size-4" aria-hidden="true" />
                </LinkButton>

                <p className="text-muted-foreground text-center text-xs leading-5">
                    New customers only. Choose billing at checkout. Cancel
                    anytime.
                </p>
            </div>
        </div>
    );
};
