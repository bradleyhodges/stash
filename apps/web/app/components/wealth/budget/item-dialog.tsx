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
    SelectGroup,
    SelectItem,
    SelectSeparator,
} from "@repo/design-system/components/select";
import { Spinner } from "@repo/design-system/components/spinner";
import { TagInput } from "@repo/design-system/components/tag-input";
import { Textarea } from "@repo/design-system/components/textarea";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconArrowNarrowLeftDashed,
    IconArrowNarrowRightDashed,
    IconPencil,
    IconPlus,
} from "@tabler/icons-react";
import { type ReactElement, useEffect, useState } from "react";

import { env } from "@/env";
import Link from "@/lib/link";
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
import { ListSelectField, SelectField } from "../forms/select-field";
import { BillRuleDialog } from "../matching/rule-dialog";
import { PayeeInput } from "../payees/payee-input";
import { InfoPopover } from "../shared/info-popover";
import { TextLink } from "../shared/text-link";
import { ViewTabsList, ViewTabsPanel } from "../shared/view-tabs";
import { BudgetCalendarOptions } from "./calendar-options";
import {
    type BudgetItemDialogSection,
    budgetItemDialogSections,
} from "./item-dialog-sections";
import { BudgetPayoffTab } from "./payoff-tab";
import { useBudgetEditor, useBudgetPagePlan } from "./plan-provider";
import { BudgetPriorityIcon } from "./priority-icon";

export function BudgetItemDialog({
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
                    items={Object.entries(budgetItemDialogSections)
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
}

interface BudgetItemFieldContext {
    item: BudgetEditorItem;
    entry: RoutedEntry | undefined;
    currency: string;
    amountVersion: number;
    initialAmount: number;
    updateBudget: (
        change: Partial<NonNullable<BudgetEditorItem["budget"]>>,
    ) => void;
    update: (change: Partial<BudgetEditorItem>) => void;
    existingRule: BillMatchingRule | undefined;
    setLocalRule: React.Dispatch<React.SetStateAction<BillMatchingRule | null>>;
    categories: string[];
    plan: NonNullable<ReturnType<typeof useBudgetPagePlan>["data"]>;
    sourceAccount: boolean;
    rules: ReturnType<typeof useBillMatchingRules>;
    localRule: BillMatchingRule | null;
    setInitialAmount: React.Dispatch<React.SetStateAction<number>>;
    setAmountVersion: React.Dispatch<React.SetStateAction<number>>;
    editor: ReturnType<typeof useBudgetEditor>;
    eligibleForAcceleratedPayoff: boolean | null | undefined;
    setPendingTag: React.Dispatch<React.SetStateAction<boolean>>;
}

function BudgetPaymentFields({
    item,
    entry,
    currency,
    amountVersion,
    initialAmount,
    updateBudget,
    update,
    existingRule,
    setLocalRule,
}: Pick<
    BudgetItemFieldContext,
    | "item"
    | "entry"
    | "currency"
    | "amountVersion"
    | "initialAmount"
    | "updateBudget"
    | "update"
    | "existingRule"
    | "setLocalRule"
>) {
    return (
        <>
            {" "}
            {item.budget ? (
                <>
                    <Field
                        name="name"
                        label="Item name"
                        placeholders={[
                            "eg. Rent",
                            "eg. Groceries",
                            "eg. Cat food",
                            "eg. McDonnell Douglas AV-8B Harrier II fighter jet",
                            "eg. Car insurance",
                            "eg. Phone bill",
                            "eg. Fuel",
                        ]}
                        maxLength={160}
                        required
                        value={item.budget.name}
                        onChange={(event) =>
                            updateBudget({
                                name: event.target.value,
                            })
                        }
                    />

                    <FormGrid>
                        <MoneyField
                            key={amountVersion}
                            name="amount"
                            label="Budgeted amount"
                            currency={currency}
                            defaultValue={initialAmount}
                            max={1_000_000_000}
                            forcedPrecision={2}
                            onInput={(event) => {
                                const amount = Number(
                                    event.currentTarget.value.replaceAll(
                                        ",",
                                        "",
                                    ),
                                );
                                if (Number.isFinite(amount))
                                    updateBudget({
                                        amount,
                                    });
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
                                {
                                    value: "expense",
                                    label: "Expense",
                                    icon: (
                                        <IconArrowNarrowLeftDashed
                                            className="text-amber-700"
                                            stroke={2}
                                        />
                                    ),
                                },
                                {
                                    value: "income",
                                    label: "Other income",
                                    disabled: Boolean(existingRule),
                                    icon: (
                                        <IconArrowNarrowRightDashed
                                            className="text-emerald-700"
                                            stroke={2}
                                        />
                                    ),
                                },
                            ]}
                            hint={
                                existingRule
                                    ? "Remove bill matching in Transaction rules before changing this to income."
                                    : undefined
                            }
                            onValueChange={(value) => {
                                if (value === "income") {
                                    update({
                                        fundingSourceKey: null,
                                    });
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
                    <Field
                        name="additionalDates"
                        label="Additional payment dates"
                        help="Separate dates with commas, using YYYY-MM-DD. Up to 100 dates."
                        defaultValue={item.budget.additionalDates?.join(", ")}
                        onValueChange={(value) =>
                            updateBudget({
                                additionalDates: value
                                    .split(/[\s,]+/)
                                    .filter(Boolean),
                            })
                        }
                    />
                    <Field
                        name="excludedDates"
                        label="Skipped payment dates"
                        help="Skipped dates take precedence over additional dates."
                        defaultValue={item.budget.excludedDates?.join(", ")}
                        onValueChange={(value) =>
                            updateBudget({
                                excludedDates: value
                                    .split(/[\s,]+/)
                                    .filter(Boolean),
                            })
                        }
                    />
                </>
            ) : (
                <p className="text-sm text-kumo-subtle">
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
        </>
    );
}

function BudgetOrganisationFields({
    item,
    entry,
    categories,
    update,
}: Pick<BudgetItemFieldContext, "item" | "entry" | "categories" | "update">) {
    return (
        <>
            {" "}
            <FormGrid>
                <SelectField
                    name="category"
                    label="Category"
                    value={item.category}
                    onValueChange={(value) =>
                        update({
                            category: value ?? "Uncategorised",
                        })
                    }
                    className={cn(
                        item.category?.toLowerCase() === "uncategorised" &&
                            "[&>*[data-slot='select-value']]:text-muted-foreground!",
                    )}
                >
                    {categories.find(
                        (category) =>
                            category?.toLowerCase() === "uncategorised",
                    ) && (
                        <>
                            <SelectGroup>
                                <SelectItem value="" disabled>
                                    {item.category}
                                </SelectItem>
                            </SelectGroup>

                            <SelectSeparator />
                        </>
                    )}

                    <SelectGroup>
                        {categories
                            .filter(
                                (category) =>
                                    category?.toLowerCase() !== "uncategorised",
                            )
                            .map((category) => (
                                <SelectItem key={category} value={category}>
                                    {category}
                                </SelectItem>
                            ))}
                    </SelectGroup>
                </SelectField>

                <ListSelectField
                    name="priority"
                    label="Priority"
                    help={
                        <>
                            Priority helps Stash organise your budget and bills
                            by ensuring high-priority items are paid every
                            month, providing suggestions when your income
                            doesn't cover all expenses, and other helpful
                            features.{" "}
                            <Link
                                href={`${env.NEXT_PUBLIC_DOCS_URL}/features/budgeting/priorities`}
                                target="_blank"
                                prefetch={false}
                            >
                                Learn more
                            </Link>
                        </>
                    }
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
                            priority: value as BudgetEditorItem["priority"],
                        })
                    }
                />
            </FormGrid>
            <Field
                label="Payee"
                help={`Enter the name of the person, business, or organisation that ${entry ? "you usually pay for this item" : "you'll be paying"}`}
            >
                {(field) => (
                    <PayeeInput
                        {...field}
                        value={item.merchant}
                        payeeId={item.payeeId}
                        onChange={update}
                    />
                )}
            </Field>
        </>
    );
}

function BudgetFundingFields({
    item,
    entry,
    plan,
    currency,
    sourceAccount,
    update,
}: Pick<
    BudgetItemFieldContext,
    "item" | "entry" | "plan" | "currency" | "sourceAccount" | "update"
>) {
    return (
        <>
            {" "}
            <FormGrid>
                {sourceAccount ? (
                    <p className="text-sm text-kumo-subtle">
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
                        help={`This is the account that ${entry ? "you use to pay for this item" : "you'll be paying from"}. This includes any cards attached to the account. This is for planning only and no money will be transferred by Stash.`}
                        value={item.accountId}
                        items={[
                            {
                                value: null,
                                label: "Not assigned",
                            },
                            ...plan.accounts
                                .filter(
                                    (account) => account.currency === currency,
                                )
                                .sort((a, b) => a.name.localeCompare(b.name))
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

                {(item.budget?.direction ?? entry?.direction) === "expense" && (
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
            </FormGrid>
        </>
    );
}

function BudgetMatchingFields({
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
>) {
    return (
        <>
            {" "}
            {(item.budget?.direction ?? entry?.direction) === "expense" && (
                <div className="space-y-2 border-t border-kumo-line pt-4">
                    <p className="flex items-center gap-1 text-sm font-semibold text-[#32373d]">
                        Automatic bill matching{" "}
                        <InfoPopover title="Automatic bill matching">
                            Stash can automatically match future transactions to
                            this budget item to keep track of your spending
                            against this budget item.{" "}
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
                                    amount:
                                        item.budget?.amount ?? entry?.amount,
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
                                                      frequency:
                                                          prefill.frequency,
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
                                This matching rule will be saved with your
                                budget.
                            </p>
                        )}
                    </div>
                </div>
            )}
        </>
    );
}

function BudgetPayoffPanel({
    item,
    entry,
    plan,
    currency,
    editor,
    eligibleForAcceleratedPayoff,
    update,
}: Pick<
    BudgetItemFieldContext,
    | "item"
    | "entry"
    | "plan"
    | "currency"
    | "editor"
    | "eligibleForAcceleratedPayoff"
    | "update"
>) {
    return (
        <>
            {" "}
            {eligibleForAcceleratedPayoff && (
                <ViewTabsPanel
                    key="payoff"
                    value="payoff"
                    className="space-y-5"
                    noWorkspaceStyles
                >
                    {entry?.loan && entry.amount === null ? (
                        <p className="text-sm text-kumo-subtle">
                            Set the scheduled repayment and cadence in{" "}
                            <TextLink href={entry.href}>Liabilities</TextLink>{" "}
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
                    ) : undefined}
                </ViewTabsPanel>
            )}
        </>
    );
}

function BudgetAdditionalFields({
    item,
    update,
    setPendingTag,
}: Pick<BudgetItemFieldContext, "item" | "update" | "setPendingTag">) {
    return (
        <>
            {" "}
            {item.budget && (
                <>
                    <Field label="Description">
                        {(field) => (
                            <Textarea
                                {...field}
                                name="description"
                                maxLength={2000}
                                value={item.description ?? ""}
                                onChange={(event) =>
                                    update({
                                        description: event.target.value,
                                    })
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
                </>
            )}
        </>
    );
}

function budgetItemDraftChanged(
    item: BudgetEditorItem | null,
    initial: string,
    pendingTag: boolean,
    localRule: BillMatchingRule | null,
    existingRule: BillMatchingRule | undefined,
) {
    return (
        pendingTag ||
        Boolean(item && JSON.stringify(item) !== initial) ||
        Boolean(
            localRule &&
                JSON.stringify(billRuleInput(localRule)) !==
                    JSON.stringify(existingRule && billRuleInput(existingRule)),
        )
    );
}

function defaultBudgetItemTrigger(
    entry: RoutedEntry | undefined,
    category: string | undefined,
) {
    return (
        <Button
            variant="ghost"
            shape="square"
            aria-label={
                entry ? `Edit ${entry.name}` : `Add item to ${category}`
            }
            icon={
                entry ? (
                    <IconPencil className="size-4" />
                ) : (
                    <IconPlus className="size-4" />
                )
            }
        />
    );
}
