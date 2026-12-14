"use client";

import { billMerchantNames } from "@repo/database/budget-matching/matcher";
import { Button } from "@repo/design-system/components/button";
import type { BillMatchingRule } from "@repo/shared/budget-matching/types";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import type { JSX } from "react";
import { RecordsSample } from "@/app/components/loading/records";
import {
    useBillMatchingCommand,
    useBillMatchingRules,
} from "@/lib/wealth/bill-matching";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { money } from "@/lib/wealth/format";
import { EntryDialog } from "../forms/entry-dialog";
import { LoadState } from "../shared/load-state";
import { TextLink } from "../shared/text-link";
import { BillRuleDialog } from "./rule-dialog";

/** Lists saved rules and identifies expense sources that still need matching criteria. */
export const BillMatchingRulesList = (): JSX.Element => {
    const query = useBillMatchingRules();
    const budget = useBudgetPlan();
    const save = useBillMatchingCommand();
    if (!query.data || !budget.data)
        return (
            <LoadState
                label="Loading matching rules…"
                error={query.error ?? budget.error}
                retry={() => {
                    void query.refetch();
                    void budget.refetch();
                }}
            >
                <RecordsSample />
            </LoadState>
        );
    const sources = budget.data.entries
        .filter(
            (entry) =>
                entry.direction === "expense" &&
                (entry.source === "budget" || entry.source === "liability"),
        )
        .map((entry) => ({
            id: entry.id,
            name: entry.name,
            currency: entry.currency,
            merchant: entry.merchant,
            amount: entry.amount,
        }));
    const unconfigured = sources.filter(
        (source) =>
            !query.data.rules.some((rule) => rule.sourceKey === source.id),
    );

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-2xl text-sm text-kumo-subtle">
                    Link bank payments to budget items. All enabled conditions
                    must match.
                </p>

                {unconfigured.length > 0 && (
                    <BillRuleDialog
                        sources={unconfigured}
                        trigger={
                            <Button
                                variant="primary"
                                aria-label="Add new bill matching rule"
                                icon={<IconPlus className="size-4" />}
                            >
                                Add rule
                            </Button>
                        }
                    />
                )}
            </div>

            {(query.error || budget.error) && (
                <p role="alert" className="text-sm text-destructive">
                    The latest matching rules could not be loaded. Refresh
                    before making changes.
                </p>
            )}

            {query.data.rules.length ? (
                <ul className="divide-y divide-kumo-line rounded-lg border border-kumo-line">
                    {query.data.rules.map((rule) => {
                        const source = sources.find(
                            (source) => source.id === rule.sourceKey,
                        );
                        const sourceIssue =
                            query.data.sourceIssues?.[rule.id] ??
                            (!source || source.currency !== rule.currency
                                ? "This item's currency changed or it is no longer available."
                                : null);
                        const available = !sourceIssue;

                        return (
                            <li
                                key={rule.id}
                                className="flex flex-wrap items-center gap-3 px-4 py-4"
                            >
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium">
                                        {rule.name}

                                        <span className="ml-2 text-xs font-normal text-kumo-subtle">
                                            {!available
                                                ? "Needs review"
                                                : rule.enabled
                                                  ? "Active"
                                                  : "Paused"}
                                        </span>
                                    </p>

                                    {!available && (
                                        <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                                            {sourceIssue} Remove this rule to
                                            set up matching again.
                                        </p>
                                    )}

                                    <p className="mt-1 text-sm text-kumo-subtle">
                                        {describeRule(rule)}
                                    </p>

                                    <p className="mt-1 text-xs text-kumo-subtle">
                                        Budget item:{" "}
                                        {source?.name ?? "Unavailable item"}
                                    </p>
                                </div>

                                {available && (
                                    <BillRuleDialog
                                        rule={rule}
                                        source={source}
                                        sources={sources}
                                        isRulePersisted
                                        triggerLabel="Edit rule"
                                    />
                                )}

                                <EntryDialog
                                    title={`Remove ${rule.name}?`}
                                    description="Future payments will no longer be linked by this rule."
                                    submitLabel="Remove rule"
                                    buttonStyle="destructive"
                                    trigger={
                                        <Button
                                            variant="ghost"
                                            shape="square"
                                            aria-label={`Remove ${rule.name}`}
                                            icon={
                                                <IconTrash className="size-4" />
                                            }
                                        />
                                    }
                                    onSubmit={(_, requestId) =>
                                        save({
                                            action: "rule.delete",
                                            requestId,
                                            id: rule.id,
                                        })
                                    }
                                >
                                    <p className="text-sm">
                                        Your budget item and bank transactions
                                        will remain.
                                    </p>
                                </EntryDialog>
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <div className="rounded-lg border border-dashed border-kumo-line px-6 py-10 text-center">
                    <p className="font-medium">Link your first bill</p>

                    <p className="mt-2 text-sm text-kumo-subtle">
                        Choose an expense and select past payments to build a
                        matching rule.
                    </p>

                    {!sources.length && (
                        <p className="mt-3 text-sm">
                            <TextLink href="/budget">
                                Add a budget item
                            </TextLink>{" "}
                            first.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
};

/**
 * Summarizes a rule's saved merchant and other criteria as readable list text.
 *
 * @param rule - The saved matching rule whose criteria are shown.
 *
 * @returns The description strings for its configured criteria.
 */
const describeRule = (rule: BillMatchingRule): string => {
    const names = billMerchantNames(rule);

    return [
        rule.merchantId || names.length
            ? names.length
                ? `Merchant: ${[...(rule.merchantId ? ["selected merchant"] : []), ...names].join(" or ")}`
                : "Same merchant"
            : null,
        rule.amount !== null
            ? `${money(rule.amount, rule.currency)}${rule.amountTolerance ? ` ± ${money(rule.amountTolerance, rule.currency)}` : " exactly"}`
            : null,
        rule.intervalDays !== null
            ? `${rule.intervalDays} days since the last charge${rule.intervalToleranceDays ? ` ± ${rule.intervalToleranceDays} days` : ""}`
            : null,
        rule.descriptionKeywords.length
            ? `Description contains ${rule.descriptionKeywords.map((word) => `“${word}”`).join(" and ")}`
            : null,
        rule.transfersOnly ? "Transfers only" : null,
        rule.fromAccountIds?.length
            ? `From ${rule.fromAccountIds.length} ${rule.fromAccountIds.length === 1 ? "account" : "accounts"}`
            : null,
        rule.toAccountIds?.length
            ? `To ${rule.toAccountIds.length} ${rule.toAccountIds.length === 1 ? "account" : "accounts"}`
            : null,
    ]
        .filter(Boolean)
        .join(" · ");
};
