"use client";

import type {
    BudgetColumn,
    BudgetEditorItem,
} from "@repo/database/budget/editor-types";
import { DEFAULT_BUDGET_COLUMNS } from "@repo/database/budget/editor-types";
import { billRuleInput } from "@repo/database/budget-matching/inputs";
import type { BillMatchingRule } from "@repo/database/budget-matching/types";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    createContext,
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { toast } from "sonner";

import {
    applyBudgetBulkAction,
    type BudgetBulkAction,
} from "@/lib/wealth/budget-bulk";
import {
    budgetCategoryNames,
    budgetGroupId,
} from "@/lib/wealth/budget-categories";
import {
    type BudgetDraft,
    changedBudgetItems,
    createBudgetDraft,
    draftChanged,
    previewBudgetDraft,
    rebaseBudgetDraft,
    setDraftItem,
} from "@/lib/wealth/budget-editor";
import { useBudgetPlan, useBudgetPlanCommand } from "@/lib/wealth/budget-plan";
import { useUnsavedBudget } from "@/lib/wealth/use-unsaved-budget";

import { LoadState } from "../shared/load-state";
import { Notice } from "../shared/notice";

const BudgetPlanContext = createContext<ReturnType<
    typeof useBudgetPlan
> | null>(null);

const BudgetEditContext = createContext<ReturnType<
    typeof useBudgetEditSession
> | null>(null);

function useBudgetEditSession(query: ReturnType<typeof useBudgetPlan>) {
    const saveCommand = useBudgetPlanCommand();
    const [draft, setDraft] = useState<BudgetDraft | null>(null);
    const [selection, setSelection] = useState<string[]>([]);
    const [bulkMessage, setBulkMessage] = useState<string | null>(null);
    const selectedSourceKeys = new Set(selection);
    const selectedItems =
        draft?.items.filter((item) => selectedSourceKeys.has(item.sourceKey)) ??
        [];
    const selectedKeys = new Set(selectedItems.map((item) => item.sourceKey));
    const [modalItem, setModalItem] = useState<BudgetEditorItem | null>(null);
    const [modalDirty, setModalDirty] = useState(false);
    const [invalidAmounts, setInvalidAmounts] = useState<string[]>([]);
    const setInvalidAmount = useCallback(
        (key: string, invalid: boolean) =>
            setInvalidAmounts((current) =>
                invalid
                    ? current.includes(key)
                        ? current
                        : [...current, key]
                    : current.filter((item) => item !== key),
            ),
        [],
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [columns, setColumns] = useState<BudgetColumn[] | null>(null);
    const [savingColumns, setSavingColumns] = useState(false);
    const request = useRef<{ body: string; id: string } | null>(null);
    const resetEditSession = () => {
        setDraft(null);
        setSelection([]);
        setBulkMessage(null);
        setModalItem(null);
        setModalDirty(false);
        setInvalidAmounts([]);
        setError(null);
        request.current = null;
    };
    const previewDraft = useMemo(() => {
        if (!draft || !modalItem) return draft;
        const current = draft.items.find(
            (item) => item.sourceKey === modalItem.sourceKey,
        );

        // A row owns its dialog: regroup only after Apply so category/type edits cannot unmount it.
        return setDraftItem(draft, {
            ...modalItem,
            category: current?.category ?? modalItem.category,
            ...(modalItem.budget && current?.budget
                ? {
                      budget: {
                          ...modalItem.budget,
                          direction: current.budget.direction,
                      },
                  }
                : {}),
        });
    }, [draft, modalItem]);
    const preview = useMemo(
        () => (previewDraft ? previewBudgetDraft(previewDraft) : query.data),
        [previewDraft, query.data],
    );
    const tablePlan = useMemo(
        () => (draft ? previewBudgetDraft(draft) : query.data),
        [draft, query.data],
    );
    const [retainedGroups, setRetainedGroups] = useState<ReadonlySet<string>>(
        () => new Set(),
    );
    // Page ownership keeps emptied groups through Save, Cancel and tab switches, but not a new visit.
    useEffect(() => {
        if (!preview || modalItem) return;
        const populated = preview.entries
            .filter((entry) => !entry.endDate || entry.endDate >= preview.asOf)
            .map(budgetGroupId);
        setRetainedGroups((current) =>
            populated.every((id) => current.has(id))
                ? current
                : new Set([...current, ...populated]),
        );
    }, [preview, modalItem]);
    const dirty =
        modalDirty ||
        invalidAmounts.length > 0 ||
        Boolean(previewDraft && draftChanged(previewDraft));
    useUnsavedBudget(dirty, resetEditSession, saving || savingColumns);

    return {
        draft,
        setDraft,
        preview,
        tablePlan,
        retainedGroups,
        dirty,
        saving,
        error,
        setError,
        setModalItem,
        setModalDirty,
        setInvalidAmount,
        selectedItems,
        selectedKeys,
        bulkMessage,
        selectItems(keys: string[], checked: boolean) {
            if (!draft || saving) return;
            const available = new Set(
                draft.items.map((item) => item.sourceKey),
            );
            const changedKeys = new Set(keys);
            setSelection((current) =>
                checked
                    ? [
                          ...new Set([
                              ...current,
                              ...keys.filter((key) => available.has(key)),
                          ]),
                      ]
                    : current.filter((key) => !changedKeys.has(key)),
            );
            setBulkMessage(null);
        },
        bulkAction(action: BudgetBulkAction) {
            if (!draft || saving || !selectedItems.length) return;
            const next = applyBudgetBulkAction(
                draft,
                [...selectedKeys],
                action,
            );
            if (next === draft) return;
            setDraft(next);
            if (action.type === "delete") {
                setSelection([]);
                setBulkMessage(
                    `${selectedItems.length} ${selectedItems.length === 1 ? "item" : "items"} removed from the draft.${draftChanged(next) ? " Save to apply." : ""}`,
                );
            }
        },
        editing: draft !== null,
        visibleColumns:
            draft?.visibleColumns ??
            columns ??
            query.data?.editor?.visibleColumns ??
            DEFAULT_BUDGET_COLUMNS,
        savingColumns,
        beginEdit() {
            const plan = query.data;
            if (!plan || saving || savingColumns) return;
            setDraft(
                (current) =>
                    current ?? createBudgetDraft(plan, columns ?? undefined),
            );
            setSelection([]);
            setBulkMessage(null);
            setError(null);
        },
        finishEdit() {
            if (saving) return;
            if (
                dirty &&
                !window.confirm("Discard your unsaved budget changes?")
            )
                return;
            resetEditSession();
        },
        cancelEdit() {
            if (!saving) resetEditSession();
        },
        archiveItem(sourceKey: string) {
            if (saving || savingColumns) return;
            setDraft((current) => {
                const next =
                    current ??
                    (query.data
                        ? createBudgetDraft(query.data, columns ?? undefined)
                        : null);
                if (!next) return current;
                const archived = applyBudgetBulkAction(next, [sourceKey], {
                    type: "delete",
                });

                return archived === next ? current : archived;
            });
            setSelection((current) =>
                current.filter((key) => key !== sourceKey),
            );
            setBulkMessage(null);
            setError(null);
        },
        updateItem(item: BudgetEditorItem) {
            if (saving) return;
            setDraft((current) =>
                current
                    ? setDraftItem(current, item)
                    : query.data
                      ? setDraftItem(
                            createBudgetDraft(query.data, columns ?? undefined),
                            item,
                        )
                      : null,
            );
        },
        updateRule(rule: BillMatchingRule) {
            if (saving) return;
            setDraft((current) =>
                current
                    ? {
                          ...current,
                          matchingRules: [
                              ...current.matchingRules.filter(
                                  (item) => item.sourceKey !== rule.sourceKey,
                              ),
                              rule,
                          ],
                      }
                    : current,
            );
        },
        async save() {
            if (!draft || saving || invalidAmounts.length) return;
            if (!draftChanged(draft)) {
                resetEditSession();

                return;
            }
            const payload = {
                action: "items.save" as const,
                expectedRevision: draft.base.editor?.revision ?? "initial",
                items: changedBudgetItems(draft),
                categoryOrder: budgetCategoryNames(
                    { ...draft.base, entries: draft.items },
                    draft.categoryOrder,
                ),
                itemOrder: draft.itemOrder,
                matchingRules: draft.matchingRules.map(billRuleInput),
                deletedBudgetIds: draft.deletedBudgetIds,
                visibleColumns: draft.visibleColumns,
            };
            const body = JSON.stringify(payload);
            if (request.current?.body !== body)
                request.current = { body, id: crypto.randomUUID() };
            setSaving(true);
            setError(null);
            try {
                const promise = saveCommand({
                    ...payload,
                    requestId: request.current.id,
                });
                toast.promise(promise, {
                    loading: "Saving budget…",
                    success: (result) =>
                        result && "failures" in result && result.failures.length
                            ? "Some budget changes still need attention"
                            : "Budget saved",
                    error: (failure: unknown) =>
                        failure instanceof Error
                            ? failure.message
                            : "Your budget could not be saved. Try again.",
                });
                const result = await promise;
                setColumns(draft.visibleColumns);
                if (result && "failures" in result && result.failures.length) {
                    setDraft(rebaseBudgetDraft(draft, result));
                    request.current = null;
                    const names = new Map(
                        draft.items.map((item) => [
                            item.sourceKey,
                            item.budget?.name ??
                                draft.base.entries.find(
                                    (entry) => entry.id === item.sourceKey,
                                )?.name ??
                                "Budget item",
                        ]),
                    );
                    setError(
                        `Saved ${result.savedSourceKeys.length} items. Some changes still need attention: ${result.failures.map((failure) => `${names.get(failure.sourceKey) ?? "Budget item"}${failure.kind === "rule" ? " matching rule" : failure.kind === "delete" ? " deletion" : ""}: ${failure.error}`).join("; ")}. Your remaining changes are kept here.`,
                    );

                    return;
                }
                resetEditSession();
            } catch (failure) {
                setError(
                    failure instanceof Error
                        ? failure.message
                        : "Your budget could not be saved. Try again.",
                );
            } finally {
                setSaving(false);
            }
        },
        async saveColumns(next: BudgetColumn[]) {
            if (saving || savingColumns) return;
            if (draft) {
                setDraft((current) =>
                    current ? { ...current, visibleColumns: next } : current,
                );

                return;
            }
            setSavingColumns(true);
            setError(null);
            try {
                const promise = saveCommand({
                    action: "preferences.save",
                    requestId: crypto.randomUUID(),
                    visibleColumns: next,
                });
                toast.promise(promise, {
                    loading: "Saving columns…",
                    success: "Columns saved",
                    error: "Column preferences could not be saved.",
                });
                await promise;
                setColumns(next);
            } catch (failure) {
                setError(
                    failure instanceof Error
                        ? failure.message
                        : "Column preferences could not be saved.",
                );
            } finally {
                setSavingColumns(false);
            }
        },
    };
}

/** Own the page's plan subscription while server-composed slots remain children. */
export function BudgetPlanProvider({ children }: { children: ReactNode }) {
    const query = useBudgetPlan();
    const editor = useBudgetEditSession(query);

    return (
        <BudgetPlanContext.Provider value={query}>
            <BudgetEditContext.Provider value={editor}>
                {children}
            </BudgetEditContext.Provider>
        </BudgetPlanContext.Provider>
    );
}

export function useBudgetEditor() {
    const editor = useContext(BudgetEditContext);
    if (!editor)
        throw new Error("Budget editor must be inside BudgetPlanProvider");

    return editor;
}

export function useBudgetPagePlan() {
    const query = useContext(BudgetPlanContext);
    if (!query)
        throw new Error("Budget content must be inside BudgetPlanProvider");

    return query;
}

export function BudgetPlanContent({ children }: { children: ReactNode }) {
    const query = useBudgetPagePlan();
    if (!query.data)
        return (
            <LoadState error={query.error} retry={() => void query.refetch()} />
        );

    return (
        <>
            {query.error && (
                <Notice>
                    Your plan could not be refreshed. These are the last loaded
                    amounts.{" "}
                    <Button
                        variant="ghost"
                        onClick={() => void query.refetch()}
                    >
                        Try again
                    </Button>
                </Notice>
            )}
            {children}
        </>
    );
}
