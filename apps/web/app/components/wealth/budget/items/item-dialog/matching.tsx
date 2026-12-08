import { Button } from "@repo/design-system/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import type { JSX } from "react";
import { env } from "@/env";
import Link from "@/lib/link";
import { BillRuleDialog } from "../../../matching/rule-dialog";
import { InfoPopover } from "../../../shared/info-popover";

import type { BudgetItemFieldContext } from "./fields";

/** Edits the payment matching rule and retains linked transaction details while the draft changes. */
export const BudgetMatchingFields = ({
    item,
    entry,
    currency,
    rules,
    localRule,
    existingRule,
    setLocalRule,
    setInitialAmount,
    setAmountVersion,
    update,
    updateBudget,
}: Pick<
    BudgetItemFieldContext,
    | "item"
    | "entry"
    | "currency"
    | "rules"
    | "localRule"
    | "existingRule"
    | "setLocalRule"
    | "setInitialAmount"
    | "setAmountVersion"
    | "update"
    | "updateBudget"
>): JSX.Element => (
    <>
        {" "}
        {(item.budget?.direction ?? entry?.direction) === "expense" && (
            <div className="space-y-2 border-t border-kumo-line pt-4">
                <p className="flex items-center gap-1 text-sm font-semibold text-[#32373d]">
                    Automatic bill matching{" "}
                    <InfoPopover title="Automatic bill matching">
                        Stash can automatically match future transactions to
                        this budget item to keep track of your spending against
                        this budget item.{" "}
                        <Link
                            href={`${env.NEXT_PUBLIC_DOCS_URL}/features/budgeting/matching`}
                            target="_blank"
                            prefetch={false}
                        >
                            Learn more
                        </Link>
                    </InfoPopover>
                </p>

                <div className="flex flex-row items-center gap-2">
                    {rules.isPending ? (
                        <p className="flex flex-row items-center gap-2 text-xs text-kumo-subtle">
                            <Spinner className="size-4" />
                            Loading matching rules…
                        </p>
                    ) : rules.error ? (
                        <div>
                            <p
                                role="alert"
                                className="text-sm text-destructive"
                            >
                                Matching rules could not be loaded.
                            </p>

                            <Button
                                variant="secondary"
                                onClick={() => void rules.refetch()}
                            >
                                Try again
                            </Button>
                        </div>
                    ) : (
                        <BillRuleDialog
                            rule={localRule ?? existingRule}
                            source={{
                                id: item.sourceKey,
                                name:
                                    item.budget?.name ||
                                    entry?.name ||
                                    "Budget item",
                                currency,
                                merchant: item.merchant,
                                amount: item.budget?.amount ?? entry?.amount,
                                frequency: item.budget?.frequency,
                                nextDue: item.budget?.nextDue,
                            }}
                            onApply={(rule, prefill) => {
                                setLocalRule(rule);
                                if (!prefill) return;
                                if (prefill.merchant)
                                    update({
                                        merchant: prefill.merchant,
                                        payeeId: null,
                                    });
                                if (item.budget) {
                                    if (prefill.amount != null) {
                                        setInitialAmount(prefill.amount);
                                        setAmountVersion(
                                            (version) => version + 1,
                                        );
                                    }
                                    updateBudget({
                                        ...(prefill.amount != null
                                            ? {
                                                  amount: prefill.amount,
                                              }
                                            : {}),
                                        ...(prefill.frequency
                                            ? {
                                                  frequency: prefill.frequency,
                                              }
                                            : {}),
                                        ...(prefill.nextDue
                                            ? {
                                                  nextDue: prefill.nextDue,
                                              }
                                            : {}),
                                    });
                                }
                            }}
                        />
                    )}

                    {localRule && (
                        <p className="text-xs text-kumo-subtle">
                            This matching rule will be saved with your budget.
                        </p>
                    )}
                </div>
            </div>
        )}
    </>
);
