import {
    privateBudgetCommand,
    privateBudgetEditorItem,
    privateMatchingCommand,
    privateMatchingRule,
    publicBudgetCommand,
    publicBudgetEditorItem,
    publicMatchingCommand,
    publicMatchingRule,
} from "@repo/database/records/wire/budget";
import { wireSchema } from "@repo/database/records/wire/schema";
import { budgetEditorItemSchema as internalBudgetEditorItem } from "@repo/shared/budget/editor-schemas";
import { budgetPlanCommandSchema as internalBudgetCommand } from "@repo/shared/budget/schemas";
import {
    billMatchingCommandSchema as internalMatchingCommand,
    billMatchingRuleSchema as internalMatchingRule,
} from "@repo/shared/budget-matching/schemas";

export const budgetPlanCommandSchema = wireSchema(
    internalBudgetCommand,
    privateBudgetCommand,
    publicBudgetCommand,
);
export const budgetEditorItemSchema = wireSchema(
    internalBudgetEditorItem,
    privateBudgetEditorItem,
    publicBudgetEditorItem,
);
export const billMatchingCommandSchema = wireSchema(
    internalMatchingCommand,
    privateMatchingCommand,
    publicMatchingCommand,
);
export const billMatchingRuleSchema = wireSchema(
    internalMatchingRule,
    privateMatchingRule,
    publicMatchingRule,
);
