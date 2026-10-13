"use client";

import type { RoutedEntry } from "@repo/database/budget/allocation-types";
import {
    BUDGET_PRIORITIES,
    type BudgetEditorItem,
    type BudgetPriority,
} from "@repo/database/budget/editor-types";
import { billRuleInput } from "@repo/database/budget-matching/inputs";
import type { BillMatchingRule } from "@repo/database/budget-matching/types";
import { createPublicId } from "@repo/database/records/identifiers";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import { TagInput } from "@repo/design-system/components/tag-input";
import { Textarea } from "@repo/design-system/components/textarea";
import { IconPencil, IconPlus } from "@tabler/icons-react";
import { motion, useReducedMotion } from "framer-motion";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";
import { useBillMatchingRules } from "@/lib/wealth/bill-matching";
import { budgetCategoryNames } from "@/lib/wealth/budget-categories";
import { editableBudget } from "@/lib/wealth/budget-editor";
import { budgetEditorItemSchema } from "@/lib/wealth/budget-schemas";
import type { Frequency } from "@/lib/wealth/types";
import { AccountSelectField } from "../forms/account-select-field";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { FREQUENCIES } from "../forms/recurring-amount";
import { ListSelectField } from "../forms/select-field";
import { BillRuleDialog } from "../matching/rule-dialog";
import { PayeeInput } from "../payees/payee-input";
import { TextLink } from "../shared/text-link";
import { BudgetCalendarOptions } from "./calendar-options";
import { BudgetPayoffTab } from "./payoff-tab";
import { useBudgetEditor, useBudgetPagePlan } from "./plan-provider";
import { BudgetPriorityIcon } from "./priority-icon";

export function BudgetItemDialog({
    entry,
    category,
    direction = "expense",
    trigger,
    ...control
}: {
    entry?: RoutedEntry;
    category?: string;
    direction?: "income" | "expense";
    trigger?: ReactElement;
} & Pick<
    EntryDialogControl,
    "handle" | "finalFocus" | "initiallyOpen" | "onClose"
>) {
    const editor = useBudgetEditor();
    const { data: plan } = useBudgetPagePlan();
    const [item, setItem] = useState<BudgetEditorItem | null>(null);
    const [initial, setInitial] = useState("");
    const [initialAmount, setInitialAmount] = useState(0);
    const [pendingTag, setPendingTag] = useState(false);
    const [amountVersion, setAmountVersion] = useState(0);
    const [opened, setOpened] = useState(false);
    const rules = useBillMatchingRules(opened);
    const [localRule, setLocalRule] = useState<BillMatchingRule | null>(null);
    const existingRule =
        editor.draft?.matchingRules.find(
            (rule) => rule.sourceKey === item?.sourceKey,
        ) ??
        rules.data?.rules.find((rule) => rule.sourceKey === item?.sourceKey);
    const dirty =
        pendingTag ||
        Boolean(item && JSON.stringify(item) !== initial) ||
        Boolean(
            localRule &&
                JSON.stringify(billRuleInput(localRule)) !==
                    JSON.stringify(existingRule && billRuleInput(existingRule)),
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
    const currency = item?.budget?.currency ?? entry?.currency ?? "AUD";
    const sourceAccount =
        entry?.source === "employment" || entry?.source === "rental";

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
                                  currency: "AUD",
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
            trigger={
                trigger ?? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={
                            entry
                                ? `Edit ${entry.name}`
                                : `Add item to ${category}`
                        }
                        icon={
                            entry ? (
                                <IconPencil className="size-4" />
                            ) : (
                                <IconPlus className="size-4" />
                            )
                        }
                    />
                )
            }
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
            description="Apply your changes here, then save the budget when you're ready."
        >
            {item && (
                <BudgetItemPanels
                    payoff={
                        entry?.loan && entry.amount === null ? (
                            <p className="text-kumo-subtle text-sm">
                                Set the scheduled repayment and cadence in{" "}
                                <TextLink href={entry.href}>
                                    Liabilities
                                </TextLink>{" "}
                                before adding an extra payment.
                            </p>
                        ) : entry?.loan ? (
                            <BudgetPayoffTab
                                loan={entry.loan}
                                asOf={plan.asOf}
                                currency={currency}
                                savedExtra={
                                    editor.draft?.base.entries.find(
                                        (row) => row.id === entry.id,
                                    )?.extraMonthlyPayment ??
                                    entry.extraMonthlyPayment ??
                                    0
                                }
                                extra={item.extraMonthlyPayment ?? 0}
                                onChange={(extraMonthlyPayment) =>
                                    update({ extraMonthlyPayment })
                                }
                            />
                        ) : undefined
                    }
                >
                    {item.budget ? (
                        <>
                            <Field
                                name="name"
                                label="Item name"
                                maxLength={160}
                                required
                                value={item.budget.name}
                                onChange={(event) =>
                                    updateBudget({ name: event.target.value })
                                }
                            />
                            <FormGrid>
                                <MoneyField
                                    key={amountVersion}
                                    name="amount"
                                    label="Each payment"
                                    currency={currency}
                                    defaultValue={initialAmount}
                                    max={1_000_000_000}
                                    onInput={(event) => {
                                        const amount = Number(
                                            event.currentTarget.value.replaceAll(
                                                ",",
                                                "",
                                            ),
                                        );
                                        if (Number.isFinite(amount))
                                            updateBudget({ amount });
                                    }}
                                />
                                <ListSelectField
                                    name="frequency"
                                    label="Cadence"
                                    value={item.budget.frequency}
                                    items={FREQUENCIES}
                                    onValueChange={(value) =>
                                        updateBudget({
                                            frequency: value as Frequency,
                                        })
                                    }
                                />
                            </FormGrid>
                            <FormGrid>
                                <ListSelectField
                                    name="direction"
                                    label="Type"
                                    value={item.budget.direction}
                                    items={[
                                        { value: "expense", label: "Expense" },
                                        {
                                            value: "income",
                                            label: "Other income",
                                            disabled: Boolean(existingRule),
                                        },
                                    ]}
                                    hint={
                                        existingRule
                                            ? "Remove bill matching in Transaction rules before changing this to income."
                                            : undefined
                                    }
                                    onValueChange={(value) => {
                                        if (value === "income") {
                                            update({ fundingSourceKey: null });
                                            setLocalRule(null);
                                        }
                                        updateBudget({
                                            direction:
                                                value === "income"
                                                    ? "income"
                                                    : "expense",
                                        });
                                    }}
                                />
                                <Field
                                    name="nextDue"
                                    label="Next due date"
                                    type="date"
                                    required
                                    value={item.budget.nextDue}
                                    onValueChange={(nextDue) =>
                                        updateBudget({ nextDue })
                                    }
                                />
                            </FormGrid>
                        </>
                    ) : (
                        <p className="text-kumo-subtle text-sm">
                            The amount and cadence come from{" "}
                            <TextLink href={entry?.href ?? "/budget"}>
                                {entry?.source === "liability"
                                    ? "Liabilities"
                                    : "Income"}
                            </TextLink>
                            .{" "}
                            {entry?.loan
                                ? "Add an extra monthly payment in Accelerated payoff."
                                : "You can organise this item here."}
                        </p>
                    )}
                    <BudgetCalendarOptions
                        showInBillsCalendar={item.showInBillsCalendar ?? true}
                        notifyUpcomingPayments={
                            item.notifyUpcomingPayments ?? false
                        }
                        onShowInBillsCalendarChange={(showInBillsCalendar) =>
                            update({ showInBillsCalendar })
                        }
                        onNotifyUpcomingPaymentsChange={(
                            notifyUpcomingPayments,
                        ) => update({ notifyUpcomingPayments })}
                    />
                    <FormGrid>
                        <ListSelectField
                            name="category"
                            label="Category"
                            value={item.category}
                            items={categories.map((value) => ({
                                value,
                                label: value,
                            }))}
                            onValueChange={(value) =>
                                update({ category: value ?? "Uncategorised" })
                            }
                        />
                        <ListSelectField
                            name="priority"
                            label="Priority"
                            value={item.priority}
                            items={Object.entries(BUDGET_PRIORITIES).map(
                                ([value, label]) => ({
                                    value,
                                    label,
                                    icon: (
                                        <BudgetPriorityIcon
                                            priority={value as BudgetPriority}
                                        />
                                    ),
                                }),
                            )}
                            onValueChange={(value) =>
                                update({
                                    priority:
                                        value as BudgetEditorItem["priority"],
                                })
                            }
                        />
                    </FormGrid>
                    <Field label="Payee">
                        {(field) => (
                            <PayeeInput
                                {...field}
                                value={item.merchant}
                                payeeId={item.payeeId}
                                onChange={update}
                            />
                        )}
                    </Field>
                    <Field label="Description">
                        {(field) => (
                            <Textarea
                                {...field}
                                name="description"
                                maxLength={2000}
                                value={item.description ?? ""}
                                onChange={(event) =>
                                    update({ description: event.target.value })
                                }
                            />
                        )}
                    </Field>
                    <Field
                        label="Tags"
                        hint="Press Enter to add a tag. Up to 20 tags, 40 characters each."
                    >
                        {(field) => (
                            <TagInput
                                {...field}
                                name="tags"
                                value={item.tags ?? []}
                                onValueChange={(tags) => update({ tags })}
                                onPendingChange={setPendingTag}
                                maxTags={20}
                                maxLength={40}
                            />
                        )}
                    </Field>
                    {sourceAccount ? (
                        <p className="text-kumo-subtle text-sm">
                            Choose the receiving account in{" "}
                            <TextLink href={entry?.href ?? "/income"}>
                                Income
                            </TextLink>
                            .
                        </p>
                    ) : (
                        <AccountSelectField
                            accounts={plan.accounts}
                            name="accountId"
                            label="Pay from account"
                            value={item.accountId}
                            items={[
                                { value: null, label: "Not assigned" },
                                ...plan.accounts
                                    .filter(
                                        (account) =>
                                            account.currency === currency,
                                    )
                                    .sort((a, b) =>
                                        a.name.localeCompare(b.name),
                                    )
                                    .map((account) => ({
                                        value: account.id,
                                        label: account.name,
                                    })),
                            ]}
                            onValueChange={(value) =>
                                update({ accountId: value || null })
                            }
                        />
                    )}
                    {(item.budget?.direction ?? entry?.direction) ===
                        "expense" && (
                        <ListSelectField
                            name="fundingSourceKey"
                            label="Funded by"
                            value={item.fundingSourceKey}
                            items={[
                                {
                                    value: null,
                                    label: "Share across all income",
                                },
                                ...plan.entries
                                    .filter(
                                        (row) =>
                                            row.active &&
                                            row.direction === "income" &&
                                            row.currency === currency,
                                    )
                                    .map((row) => ({
                                        value: row.id,
                                        label: row.name,
                                    })),
                            ]}
                            onValueChange={(value) =>
                                update({ fundingSourceKey: value })
                            }
                        />
                    )}
                    {(item.budget?.direction ?? entry?.direction) ===
                        "expense" && (
                        <div className="space-y-2 border-kumo-line border-t pt-4">
                            <p className="font-medium text-sm">
                                Automatic bill linking
                            </p>
                            <p className="text-kumo-subtle text-xs">
                                Use past expenses to recognise future payments
                                for this item.
                            </p>
                            {rules.isPending ? (
                                <p className="text-kumo-subtle text-xs">
                                    Loading matching rules…
                                </p>
                            ) : rules.error ? (
                                <div>
                                    <p
                                        role="alert"
                                        className="text-destructive text-sm"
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
                                        amount:
                                            item.budget?.amount ??
                                            entry?.amount,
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
                                                setInitialAmount(
                                                    prefill.amount,
                                                );
                                                setAmountVersion(
                                                    (version) => version + 1,
                                                );
                                            }
                                            updateBudget({
                                                ...(prefill.amount != null
                                                    ? { amount: prefill.amount }
                                                    : {}),
                                                ...(prefill.frequency
                                                    ? {
                                                          frequency:
                                                              prefill.frequency,
                                                      }
                                                    : {}),
                                                ...(prefill.nextDue
                                                    ? {
                                                          nextDue:
                                                              prefill.nextDue,
                                                      }
                                                    : {}),
                                            });
                                        }
                                    }}
                                />
                            )}
                            {localRule && (
                                <p className="text-kumo-subtle text-xs">
                                    This matching rule will be saved with your
                                    budget.
                                </p>
                            )}
                        </div>
                    )}
                </BudgetItemPanels>
            )}
        </EntryDialog>
    );
}

function BudgetItemPanels({
    children,
    payoff,
}: {
    children: ReactNode;
    payoff?: ReactNode;
}) {
    const [tab, setTab] = useState("details");
    const reduced = useReducedMotion();
    if (!payoff) return children;
    return (
        <Tabs
            value={tab}
            onValueChange={(value) => setTab(String(value))}
            className="gap-5"
        >
            <TabsList
                variant="line"
                className="w-full justify-start border-kumo-line border-b"
            >
                <TabsTrigger value="details" className="flex-none px-3!">
                    Details
                </TabsTrigger>
                <TabsTrigger value="payoff" className="flex-none px-3!">
                    Accelerated payoff
                </TabsTrigger>
            </TabsList>
            <TabsContent
                value="details"
                keepMounted
                className="space-y-5 [&[hidden]]:hidden"
            >
                {children}
            </TabsContent>
            <TabsContent
                value="payoff"
                keepMounted
                className="[&[hidden]]:hidden"
            >
                <motion.div
                    initial={false}
                    animate={{
                        opacity: tab === "payoff" ? 1 : 0,
                        y: tab === "payoff" || reduced ? 0 : 3,
                    }}
                    transition={{ duration: reduced ? 0 : 0.16 }}
                >
                    {payoff}
                </motion.div>
            </TabsContent>
        </Tabs>
    );
}
