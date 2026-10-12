import { wireSchema } from "@repo/database/records/wire/schema";
import {
    privateTransactionCommand,
    privateTransactionFilters,
    publicTransactionCommand,
    publicTransactionFilters,
} from "@repo/database/records/wire/transactions";
import { cashFlowFilters as internalCashFlowFilters } from "@repo/database/transactions/cash-flow";
import {
    transactionCommand as internalTransactionCommand,
    transactionFilters as internalTransactionFilters,
} from "@repo/database/transactions/schemas";

export const transactionCommand = wireSchema(
    internalTransactionCommand,
    privateTransactionCommand,
    publicTransactionCommand,
);
export const transactionFilters = wireSchema(
    internalTransactionFilters,
    privateTransactionFilters,
    publicTransactionFilters,
);
export const cashFlowFilters = wireSchema(
    internalCashFlowFilters,
    privateTransactionFilters,
    publicTransactionFilters,
);
