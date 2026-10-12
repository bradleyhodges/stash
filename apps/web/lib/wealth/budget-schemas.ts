import { budgetEditorItemSchema as internalBudgetEditorItem } from "@repo/database/budget/editor-schemas";
import { budgetPlanCommandSchema as internalBudgetCommand } from "@repo/database/budget/schemas";
import {
    billMatchingCommandSchema as internalMatchingCommand,
    billMatchingRuleSchema as internalMatchingRule,
} from "@repo/database/budget-matching/schemas";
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
