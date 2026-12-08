"use client";

import { billRuleInput } from "@repo/database/budget-matching/inputs";
import { Button } from "@repo/design-system/components/button";
import type { RoutedEntry } from "@repo/shared/budget/allocation-types";
import type { BudgetEditorItem } from "@repo/shared/budget/editor-types";
import type { BillMatchingRule } from "@repo/shared/budget-matching/types";
import { createPublicId } from "@repo/shared/records/identifiers";
import { IconPencil, IconPlus } from "@tabler/icons-react";
import type { JSX } from "react";
import { type ReactElement, useEffect, useState } from "react";
import { useBillMatchingRules } from "@/lib/wealth/bill-matching";
import { budgetCategoryNames } from "@/lib/wealth/budget-categories";
import { editableBudget } from "@/lib/wealth/budget-editor";
import { budgetEditorItemSchema } from "@/lib/wealth/budget-schemas";
import {
    EntryDialog,
    type EntryDialogControl,
} from "../../../forms/entry-dialog";
import { ViewTabsList, ViewTabsPanel } from "../../../shared/view-tabs";
import { BudgetCalendarOptions } from "../../calendar-options";
import { useBudgetEditor, useBudgetPagePlan } from "../../plan-provider";
import { BudgetAdditionalFields } from "./additional";
import { BudgetFundingFields } from "./funding";
import { BudgetMatchingFields } from "./matching";
import { BudgetOrganisationFields } from "./organisation";
import { BudgetPaymentFields } from "./payment";
import { BudgetPayoffPanel } from "./payoff";

const BUDGET_ITEM_DIALOG_SECTIONS = {
    details: "Details",
    notifications: "Notifications",
    payoff: "Accelerated payoff",
    additional: "Additional details",
} as const;

type BudgetItemDialogSection = keyof typeof BUDGET_ITEM_DIALOG_SECTIONS;

/**
 * Stages a budget item and its matching rule in the edit session while retaining its
 * original values for comparison.
 *
 * @param props - The entry, initial section, draft defaults and shared dialog controls.
 */
export const BudgetItemDialog = ({
    entry,
    category,
    direction = "expense",
    trigger,
    initialSection = "details",
    ...control
}: {
    entry?: RoutedEntry;
    category?: string;
    direction?: "income" | "expense";
    trigger?: ReactElement;
    initialSection?: BudgetItemDialogSection;
} & Pick<
    EntryDialogControl,
    "handle" | "finalFocus" | "initiallyOpen" | "onClose"
>): JSX.Element | null => {
    const editor = useBudgetEditor();
    const { data: plan } = useBudgetPagePlan();
    const [item, setItem] = useState<BudgetEditorItem | null>(null);
    const [initial, setInitial] = useState("");
    const [initialAmount, setInitialAmount] = useState(0);
    const [pendingTag, setPendingTag] = useState(false);
    const [amountVersion, setAmountVersion] = useState(0);
    const [opened, setOpened] = useState(false);

    // Fetch matching rules only after the editor opens
    const rules = useBillMatchingRules(opened);
    const [localRule, setLocalRule] = useState<BillMatchingRule | null>(null);
    const eligibleForAcceleratedPayoff = entry?.loan && entry.amount !== null;
    const [section, setSection] =
        useState<BudgetItemDialogSection>(initialSection);

    const existingRule =
        editor.draft?.matchingRules.find(
            (rule) => rule.sourceKey === item?.sourceKey,
        ) ??
        rules.data?.rules.find((rule) => rule.sourceKey === item?.sourceKey);
    const dirty = budgetItemDraftChanged(
        item,
        initial,
        pendingTag,
        localRule,
        existingRule,
    );
    const setPreview = editor.setModalItem;
    const setModalDirty = editor.setModalDirty;
    useEffect(() => {
        if (!opened) return;
        setPreview(dirty ? item : null);
        setModalDirty(dirty);

        return () => {
            setPreview(null);
            setModalDirty(false);
        };
    }, [opened, dirty, item, setPreview, setModalDirty]);
    if (!plan) return null;
    const update = (change: Partial<BudgetEditorItem>) =>
        setItem((current) => (current ? { ...current, ...change } : current));
    const updateBudget = (
        change: Partial<NonNullable<BudgetEditorItem["budget"]>>,
    ) =>
        setItem((current) =>
            current?.budget
                ? { ...current, budget: { ...current.budget, ...change } }
                : current,
        );
    const categories = [
        ...new Set([
            ...budgetCategoryNames(plan, editor.draft?.categoryOrder),
            item?.category ?? category ?? "Uncategorised",
        ]),
    ].sort((a, b) => a.localeCompare(b));
    const currency = item?.budget?.currency ?? entry?.currency ?? plan.currency;
    const sourceAccount =
        entry?.source === "employment" || entry?.source === "rental";

    const fields = {
        item,
        entry,
        currency,
        amountVersion,
        initialAmount,
        updateBudget,
        update,
        existingRule,
        setLocalRule,
        categories,
        plan,
        sourceAccount,
        rules,
        localRule,
        setInitialAmount,
        setAmountVersion,
        editor,
        eligibleForAcceleratedPayoff,
        setPendingTag,
    };

    return (
        <EntryDialog
            {...control}
            title={entry ? `Edit ${entry.name}` : "Add budget item"}
            submitLabel="Apply to budget"
            successMessage="Applied to your budget draft"
            dirty={dirty}
            trackFormChanges={false}
            onOpen={() => {
                editor.beginEdit();
                const existing =
                    entry &&
                    editor.draft?.items.find(
                        (row) => row.sourceKey === entry.id,
                    );
                const id = createPublicId("budget");
                const next: BudgetEditorItem =
                    existing ??
                    (entry
                        ? {
                              sourceKey: entry.id,
                              category: entry.category,
                              merchant: entry.merchant,
                              payeeId: entry.payeeId,
                              description: entry.description,
                              tags: entry.tags,
                              accountId: sourceAccount ? null : entry.accountId,
                              fundingSourceKey: entry.fundingSourceKey,
                              priority: entry.priority ?? "flexible",
                              showInBillsCalendar:
                                  entry.showInBillsCalendar ?? true,
                              notifyUpcomingPayments:
                                  entry.notifyUpcomingPayments ?? false,
                              ...(entry.source === "liability"
                                  ? {
                                        extraMonthlyPayment:
                                            entry.extraMonthlyPayment ?? 0,
                                    }
                                  : {}),
                              ...(entry.budget
                                  ? { budget: editableBudget(entry.budget) }
                                  : {}),
                          }
                        : {
                              sourceKey: `budget:${id}`,
                              category: category ?? "Uncategorised",
                              merchant: "",
                              accountId: null,
                              fundingSourceKey: null,
                              priority: "flexible",
                              showInBillsCalendar: true,
                              notifyUpcomingPayments: false,
                              budget: {
                                  id,
                                  name: "",
                                  direction,
                                  amount: 0,
                                  currency:
                                      editor.draft?.base.currency ??
                                      plan.currency,
                                  frequency: "month",
                                  nextDue: plan.asOf,
                              },
                          });
                setItem(next);
                setInitial(JSON.stringify(next));
                setInitialAmount(next.budget?.amount ?? 0);
                setPendingTag(false);
                setAmountVersion(0);
                setOpened(true);
                setLocalRule(null);
            }}
            onClose={() => {
                setOpened(false);
                setPreview(null);
                control.onClose?.();
            }}
            trigger={trigger ?? defaultBudgetItemTrigger(entry, category)}
            onSubmit={async () => {
                const parsed = budgetEditorItemSchema.safeParse(item);
                if (!parsed.success)
                    throw new Error(
                        parsed.error.issues[0]?.message ??
                            "Check the item details.",
                    );
                if (
                    parsed.data.budget?.direction === "income" &&
                    (existingRule || localRule)
                )
                    throw new Error(
                        "Remove the bill matching rule before changing this item to income.",
                    );
                editor.updateItem(parsed.data);
                if (localRule) editor.updateRule(localRule);
            }}
            tabsConfig={{
                value: section,
                onValueChange: setSection,
            }}
            tabsList={
                <ViewTabsList
                    label={"Add budget item"}
                    items={Object.entries(BUDGET_ITEM_DIALOG_SECTIONS)
                        .map(([key, label]) => ({
                            value: key,
                            label: label,
                        }))
                        .filter(
                            (item) =>
                                eligibleForAcceleratedPayoff ||
                                item.value !== "payoff",
                        )}
                    className="z-10 flex h-10.5 shrink-0"
                    noScroller={true}
                />
            }
            fieldsetClassName="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6"
        >
            {item && (
                <>
                    <ViewTabsPanel
                        key="details"
                        value="details"
                        className="space-y-5"
                        noWorkspaceStyles
                    >
                        <BudgetPaymentFields {...fields} item={item} />

                        <BudgetOrganisationFields {...fields} item={item} />

                        <BudgetFundingFields {...fields} item={item} />

                        <BudgetMatchingFields {...fields} item={item} />
                    </ViewTabsPanel>

                    <ViewTabsPanel
                        key="notifications"
                        value="notifications"
                        className="space-y-5"
                        noWorkspaceStyles
                    >
                        <BudgetCalendarOptions
                            showInBillsCalendar={
                                item.showInBillsCalendar ?? true
                            }
                            notifyUpcomingPayments={
                                item.notifyUpcomingPayments ?? false
                            }
                            onShowInBillsCalendarChange={(
                                showInBillsCalendar,
                            ) => update({ showInBillsCalendar })}
                            onNotifyUpcomingPaymentsChange={(
                                notifyUpcomingPayments,
                            ) => update({ notifyUpcomingPayments })}
                        />
                    </ViewTabsPanel>

                    <BudgetPayoffPanel {...fields} item={item} />

                    <ViewTabsPanel
                        key="additional"
                        value="additional"
                        className="space-y-5"
                        noWorkspaceStyles
                    >
                        <BudgetAdditionalFields {...fields} item={item} />
                    </ViewTabsPanel>
                </>
            )}
        </EntryDialog>
    );
};

const budgetItemDraftChanged = (
    item: BudgetEditorItem | null,
    initial: string,
    pendingTag: boolean,
    localRule: BillMatchingRule | null,
    existingRule: BillMatchingRule | undefined,
) => {
    return (
        pendingTag ||
        Boolean(item && JSON.stringify(item) !== initial) ||
        Boolean(
            localRule &&
                JSON.stringify(billRuleInput(localRule)) !==
                    JSON.stringify(existingRule && billRuleInput(existingRule)),
        )
    );
};

const defaultBudgetItemTrigger = (
    entry: RoutedEntry | undefined,
    category: string | undefined,
) => (
    <Button
        variant="ghost"
        shape="square"
        aria-label={entry ? `Edit ${entry.name}` : `Add item to ${category}`}
        icon={
            entry ? (
                <IconPencil className="size-4" />
            ) : (
                <IconPlus className="size-4" />
            )
        }
    />
);
