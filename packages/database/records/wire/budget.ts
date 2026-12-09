import type {
    AllocationPlan,
    ResolvedAllocation,
    RoutedEntry,
} from "@repo/shared/budget/allocation-types";
import type {
    BudgetEditorItem,
    BudgetItemsSaveResult,
    BudgetPlanResult,
} from "@repo/shared/budget/editor-types";
import type { BudgetPlanCommand } from "@repo/shared/budget/schemas";
import type { BillMatchingCommand } from "@repo/shared/budget-matching/schemas";
import type {
    BillConditions,
    BillMatchingRule,
    BillMatchingState,
    TransactionIdentity,
} from "@repo/shared/budget-matching/types";
import {
    fromPublicId,
    type PublicId,
    privateSourceKey,
    publicSourceKey,
    toPublicId,
} from "@repo/shared/records/identifiers";
import { recordHref } from "@repo/shared/records/links";
import type { Transaction } from "@repo/shared/transactions/types";
import {
    publicRecordLink,
    publicTransaction,
    publicTransactionCategory,
} from "./transactions";

const nullableId = (
    convert: typeof fromPublicId,
    kind: Parameters<typeof fromPublicId>[0],
    id: string | null,
): string | null => (id === null ? null : convert(kind, id));

/** Converts each part of a saved bank transaction identity. */
const transactionIdentity = (
    identity: TransactionIdentity,
    convert: typeof fromPublicId,
): TransactionIdentity => {
    return {
        ...identity,
        connectionId: convert("connection", identity.connectionId),
        accountId: convert("account", identity.accountId),
        transactionId: convert("txn", identity.transactionId),
        ...(identity.links
            ? { links: { account: publicRecordLink(identity.links.account) } }
            : {}),
    };
};

/** Converts the transaction and budget references carried by a matching rule. */
const matchingRule = (
    rule: BillMatchingRule,
    convert: typeof fromPublicId,
    sourceKey: typeof privateSourceKey,
): BillMatchingRule => {
    return {
        ...rule,
        id: convert("matching_rule", rule.id),
        sourceKey: sourceKey(rule.sourceKey),
        merchantId: nullableId(convert, "merchant", rule.merchantId),
        ...(rule.fromAccountIds !== undefined && {
            fromAccountIds: rule.fromAccountIds.map((id) =>
                convert("account", id),
            ),
        }),
        ...(rule.toAccountIds !== undefined && {
            toAccountIds: rule.toAccountIds.map((id) => convert("account", id)),
        }),
        seedTransactions: rule.seedTransactions.map((identity) =>
            transactionIdentity(identity, convert),
        ),
        ...(rule.links
            ? {
                  links: {
                      source: rule.links.source
                          ? publicRecordLink(rule.links.source)
                          : null,
                  },
              }
            : {}),
    };
};

export const publicMatchingRule = (rule: BillMatchingRule): BillMatchingRule =>
    matchingRule(rule, toPublicId, publicSourceKey);

export const privateMatchingRule = (rule: BillMatchingRule): BillMatchingRule =>
    matchingRule(rule, fromPublicId, privateSourceKey);

/** Converts matching rule or payment identifiers according to the command action. */
const matchingCommand = (
    command: BillMatchingCommand,
    convert: typeof fromPublicId,
    sourceKey: typeof privateSourceKey,
): BillMatchingCommand => {
    switch (command.action) {
        case "rule.save":
            return {
                ...command,
                rule: matchingRule(command.rule, convert, sourceKey),
            };
        case "rule.delete":
            return { ...command, id: convert("matching_rule", command.id) };
        case "suggest":
        case "payments.read":
            return {
                ...command,
                transactionIds: command.transactionIds.map((identity) =>
                    transactionIdentity(identity, convert),
                ),
            };
        default:
            return command;
    }
};
export const privateMatchingCommand = (
    command: BillMatchingCommand,
): BillMatchingCommand =>
    matchingCommand(command, fromPublicId, privateSourceKey);

export const publicMatchingCommand = (
    command: BillMatchingCommand,
): BillMatchingCommand => matchingCommand(command, toPublicId, publicSourceKey);

/** Serializes rule identifiers and keys shared by the matching editor. */
export const publicMatchingState = (
    state: BillMatchingState,
): BillMatchingState => {
    return {
        ...state,
        rules: state.rules.map(publicMatchingRule),
        ...(state.accounts && {
            accounts: state.accounts.map((account) => ({
                ...account,
                id: toPublicId("account", account.id),
            })),
        }),
        sourceIssues: Object.fromEntries(
            Object.entries(state.sourceIssues).map(([id, issue]) => [
                toPublicId("matching_rule", id),
                issue,
            ]),
        ),
    };
};

type PublicMatchingResult =
    | {
          transactions: Transaction[];
          success?: undefined;
          id?: undefined;
          merchantId?: undefined;
      }
    | {
          success: true;
          id: PublicId<"matching_rule">;
          transactions?: undefined;
          merchantId?: undefined;
      }
    | (BillConditions & {
          transactions?: undefined;
          success?: undefined;
          id?: undefined;
      });

/** Converts IDs in matching suggestions, selected charges and write results. */
export const publicMatchingResult = (
    result:
        | BillConditions
        | { success: true; id: string }
        | { transactions: Transaction[] },
): PublicMatchingResult => {
    if ("transactions" in result)
        return { transactions: result.transactions.map(publicTransaction) };

    return "success" in result
        ? { ...result, id: toPublicId("matching_rule", result.id) }
        : {
              ...result,
              merchantId: nullableId(toPublicId, "merchant", result.merchantId),
          };
};

/** Converts editor references while preserving omitted optional assignment fields. */
const editorItem = (
    item: BudgetEditorItem,
    convert: typeof fromPublicId,
    sourceKey: typeof privateSourceKey,
): BudgetEditorItem => {
    return {
        ...item,
        sourceKey: sourceKey(item.sourceKey),
        accountId: nullableId(convert, "account", item.accountId),
        ...(item.payeeId !== undefined
            ? { payeeId: nullableId(convert, "payee", item.payeeId) }
            : {}),
        fundingSourceKey:
            item.fundingSourceKey === null
                ? null
                : sourceKey(item.fundingSourceKey),
        ...(item.budget
            ? {
                  budget: {
                      ...item.budget,
                      id: convert("budget", item.budget.id),
                  },
              }
            : {}),
    };
};
export const publicBudgetEditorItem = (
    item: BudgetEditorItem,
): BudgetEditorItem => editorItem(item, toPublicId, publicSourceKey);

export const privateBudgetEditorItem = (
    item: BudgetEditorItem,
): BudgetEditorItem => editorItem(item, fromPublicId, privateSourceKey);

const paydaySource = (
    source: string,
    convert: typeof privateSourceKey,
): string => {
    return source === "all:fortnight" || source === "all:month"
        ? source
        : convert(source);
};

/** Converts the budget references selected by each editor action. */
const budgetCommand = (
    command: BudgetPlanCommand,
    convert: typeof fromPublicId,
    sourceKey: typeof privateSourceKey,
): BudgetPlanCommand => {
    switch (command.action) {
        case "preferences.save":
            return {
                ...command,
                ...(command.paydaySource !== undefined
                    ? {
                          paydaySource: paydaySource(
                              command.paydaySource,
                              sourceKey,
                          ),
                      }
                    : {}),
            };
        case "calendar.save":
            return {
                ...command,
                preferences: {
                    ...command.preferences,
                    sourceKey: sourceKey(command.preferences.sourceKey),
                },
            };
        case "items.save":
            return {
                ...command,
                items: command.items.map((item) =>
                    editorItem(item, convert, sourceKey),
                ),
                itemOrder: command.itemOrder.map(sourceKey),
                ...(command.deletedBudgetIds
                    ? {
                          deletedBudgetIds: command.deletedBudgetIds.map((id) =>
                              convert("budget", id),
                          ),
                      }
                    : {}),
                ...(command.matchingRules
                    ? {
                          matchingRules: command.matchingRules.map((rule) =>
                              matchingRule(rule, convert, sourceKey),
                          ),
                      }
                    : {}),
            };
        case "assignment.save":
            return {
                ...command,
                assignment: {
                    ...command.assignment,
                    sourceKey: sourceKey(command.assignment.sourceKey),
                    fundingSourceKey:
                        command.assignment.fundingSourceKey === null
                            ? null
                            : sourceKey(command.assignment.fundingSourceKey),
                    accountId: nullableId(
                        convert,
                        "account",
                        command.assignment.accountId,
                    ),
                },
            };
        case "allocation.save":
            return {
                ...command,
                allocation: {
                    ...command.allocation,
                    id: convert("allocation", command.allocation.id),
                    accountId: nullableId(
                        convert,
                        "account",
                        command.allocation.accountId,
                    ),
                    goalId: nullableId(
                        convert,
                        "goal",
                        command.allocation.goalId,
                    ),
                },
            };
        case "allocation.archive":
            return { ...command, id: convert("allocation", command.id) };
        default:
            return command;
    }
};
export const privateBudgetCommand = (
    command: BudgetPlanCommand,
): BudgetPlanCommand => budgetCommand(command, fromPublicId, privateSourceKey);

export const publicBudgetCommand = (
    command: BudgetPlanCommand,
): BudgetPlanCommand => budgetCommand(command, toPublicId, publicSourceKey);

/** Serializes an allocation and its linked account and goal. */
export const publicResolvedAllocation = (
    allocation: ResolvedAllocation,
): ResolvedAllocation => {
    return {
        ...allocation,
        id: toPublicId("allocation", allocation.id),
        href: recordHref("allocation", allocation.id),
        accountId: nullableId(toPublicId, "account", allocation.accountId),
        goalId: nullableId(toPublicId, "goal", allocation.goalId),
        ...(allocation.links
            ? {
                  links: {
                      account: allocation.links.account
                          ? publicRecordLink(allocation.links.account)
                          : null,
                      goal: allocation.links.goal
                          ? publicRecordLink(allocation.links.goal)
                          : null,
                  },
              }
            : {}),
    };
};

/** Converts a composed plan entry and the references used to navigate from it. */
const publicEntry = (entry: RoutedEntry): RoutedEntry => {
    return {
        ...entry,
        id: publicSourceKey(entry.id),
        sourceId: toPublicId(entry.source, entry.sourceId),
        href: recordHref(entry.source, entry.sourceId),
        accountId: nullableId(toPublicId, "account", entry.accountId),
        ...(entry.payeeId !== undefined
            ? { payeeId: nullableId(toPublicId, "payee", entry.payeeId) }
            : {}),
        fundingSourceKey:
            entry.fundingSourceKey === null
                ? null
                : publicSourceKey(entry.fundingSourceKey),
        ...(entry.matching
            ? {
                  matching: {
                      ...entry.matching,
                      ruleId: nullableId(
                          toPublicId,
                          "matching_rule",
                          entry.matching.ruleId,
                      ),
                  },
              }
            : {}),
        ...(entry.budget
            ? {
                  budget: {
                      ...entry.budget,
                      id: toPublicId("budget", entry.budget.id),
                      href: recordHref("budget", entry.budget.id),
                  },
              }
            : {}),
        ...(entry.links
            ? {
                  links: {
                      source: publicRecordLink(entry.links.source),
                      ...(entry.links.account !== undefined
                          ? {
                                account: entry.links.account
                                    ? publicRecordLink(entry.links.account)
                                    : null,
                            }
                          : {}),
                      ...(entry.links.funding !== undefined
                          ? {
                                funding: entry.links.funding
                                    ? publicRecordLink(entry.links.funding)
                                    : null,
                            }
                          : {}),
                      ...(entry.links.property !== undefined
                          ? {
                                property: entry.links.property
                                    ? publicRecordLink(entry.links.property)
                                    : null,
                            }
                          : {}),
                      ...(entry.links.employer !== undefined
                          ? {
                                employer: entry.links.employer
                                    ? publicRecordLink(entry.links.employer)
                                    : null,
                            }
                          : {}),
                  },
              }
            : {}),
    };
};

/** Converts the record references exposed in the composed allocation plan. */
export const publicAllocationPlan = (plan: AllocationPlan): AllocationPlan => {
    return {
        ...plan,
        entries: plan.entries.map(publicEntry),
        allocations: plan.allocations.map(publicResolvedAllocation),
        accounts: plan.accounts.map((account) => ({
            ...account,
            id: toPublicId("account", account.id),
            href: recordHref("account", account.id),
        })),
        goals: plan.goals.map((goal) => ({
            ...goal,
            id: toPublicId("goal", goal.id),
            href: recordHref("goal", goal.id),
        })),
        ...(plan.categories
            ? { categories: plan.categories.map(publicTransactionCategory) }
            : {}),
        ...(plan.editor
            ? {
                  editor: {
                      ...plan.editor,
                      paydaySource: paydaySource(
                          plan.editor.paydaySource ?? "all:fortnight",
                          publicSourceKey,
                      ),
                      itemOrder: plan.editor.itemOrder.map(publicSourceKey),
                  },
              }
            : {}),
    };
};

/** Preference and bulk-save results do not expose their internal owner key. */
export const publicBudgetResult = (
    command: BudgetPlanCommand,
    result: BudgetPlanResult,
): { success: true; id?: string } | BudgetItemsSaveResult => {
    if ("savedSourceKeys" in result)
        return {
            ...result,
            savedSourceKeys: result.savedSourceKeys.map(publicSourceKey),
            savedRuleIds: result.savedRuleIds.map((id) =>
                toPublicId("matching_rule", id),
            ),
            deletedBudgetIds: result.deletedBudgetIds.map((id) =>
                toPublicId("budget", id),
            ),
            failures: result.failures.map((failure) => ({
                ...failure,
                sourceKey: publicSourceKey(failure.sourceKey),
                ...(failure.ruleId
                    ? { ruleId: toPublicId("matching_rule", failure.ruleId) }
                    : {}),
            })),
        };
    switch (command.action) {
        case "assignment.save":
        case "calendar.save":
            return { ...result, id: publicSourceKey(result.id) };
        case "allocation.save":
        case "allocation.archive":
            return { ...result, id: toPublicId("allocation", result.id) };
        default:
            return { success: true };
    }
};
