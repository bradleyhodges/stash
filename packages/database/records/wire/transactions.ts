import { fromPublicId, toPublicId } from "@repo/shared/records/identifiers";
import {
    type RecordLink,
    recordHref,
    recordLink,
} from "@repo/shared/records/links";
import type {
    SuggestionState,
    Transaction,
    TransactionCategory,
    TransactionCommand,
    TransactionState,
} from "@repo/shared/transactions/types";
import type { CashFlow } from "../../transactions/cash-flow";
import type { TransactionSelection } from "../../transactions/filters";
import { transactionHref } from "../transaction-links";

/** Rebuild known links so the public ID and its URL always agree. */
export const publicRecordLink = (link: RecordLink): RecordLink => {
    return recordLink(link.type, link.id);
};

export const publicTransactionCategory = (
    category: TransactionCategory,
): TransactionCategory => {
    return { ...category, id: toPublicId("category", category.id) };
};

/** Serializes a transaction with its connection, account and linked resource identifiers. */
export const publicTransaction = (transaction: Transaction): Transaction => {
    const identity = {
        id: toPublicId("txn", transaction.id),
        connectionId: toPublicId("connection", transaction.connectionId),
        accountId: toPublicId("account", transaction.accountId),
    };
    const link = transaction.presentation?.link;

    return {
        ...transaction,
        ...identity,
        ...(transaction.budgetItemId !== undefined
            ? {
                  budgetItemId: transaction.budgetItemId
                      ? toPublicId("budget", transaction.budgetItemId)
                      : null,
              }
            : {}),
        merchantId:
            transaction.merchantId === null
                ? null
                : toPublicId("merchant", transaction.merchantId),
        href: transactionHref(identity),
        ...(transaction.transferDestinationAccountId && {
            transferDestinationAccountId: toPublicId(
                "account",
                transaction.transferDestinationAccountId,
            ),
        }),
        ...(transaction.transfer
            ? {
                  transfer: {
                      ...transaction.transfer,
                      counterpartId: toPublicId(
                          "txn",
                          transaction.transfer.counterpartId,
                      ),
                  },
              }
            : {}),
        ...(transaction.links
            ? { links: { account: recordLink("account", identity.accountId) } }
            : {}),
        ...(transaction.presentation
            ? {
                  presentation: {
                      ...transaction.presentation,
                      ...(link?.type && link.id
                          ? {
                                link: {
                                    ...link,
                                    ...recordLink(link.type, link.id),
                                },
                            }
                          : {}),
                  },
              }
            : {}),
    };
};

/** Serializes the transaction workspace and its owned lookup records. */
export const publicTransactionState = (
    state: TransactionState,
): TransactionState => {
    return {
        ...state,
        transactions: state.transactions.map(publicTransaction),
        rules: state.rules.map((rule) => ({
            ...rule,
            id: toPublicId("rule", rule.id),
        })),
        categories: state.categories.map(publicTransactionCategory),
        accounts: state.accounts.map((account) => ({
            ...account,
            id: toPublicId("account", account.id),
            href: recordHref("account", account.id),
        })),
    };
};

/** Serializes references and rules in the transaction suggestion state. */
export const publicSuggestionState = (
    state: SuggestionState,
): SuggestionState => {
    return {
        ...state,
        suggestions: state.suggestions.map((suggestion) => ({
            ...suggestion,
            ...(suggestion.accountId
                ? { accountId: toPublicId("account", suggestion.accountId) }
                : {}),
            ...(suggestion.links
                ? {
                      links: {
                          account: publicRecordLink(suggestion.links.account),
                      },
                  }
                : {}),
        })),
    };
};

/** Converts the identifiers required by each transaction command. */
const commandIdentifiers = (
    command: TransactionCommand,
    convert: typeof fromPublicId,
): TransactionCommand => {
    switch (command.action) {
        case "annotate":
            return {
                ...command,
                connectionId: convert("connection", command.connectionId),
                accountId: convert("account", command.accountId),
                transactionId: convert("txn", command.transactionId),
                ...(command.budgetItemId !== undefined
                    ? {
                          budgetItemId: command.budgetItemId
                              ? convert("budget", command.budgetItemId)
                              : null,
                      }
                    : {}),
            };
        case "rule.save":
            return {
                ...command,
                rule: { ...command.rule, id: convert("rule", command.rule.id) },
            };
        case "rule.delete":
            return { ...command, id: convert("rule", command.id) };
        default:
            return command;
    }
};

export const privateTransactionCommand = (
    command: TransactionCommand,
): TransactionCommand => commandIdentifiers(command, fromPublicId);

export const publicTransactionCommand = (
    command: TransactionCommand,
): TransactionCommand => commandIdentifiers(command, toPublicId);

/** Converts both the legacy single-account filter and current account selections. */
const filterIdentifiers = <T extends TransactionSelection>(
    filters: T,
    convert: typeof fromPublicId,
): T => {
    return {
        ...filters,
        ...(filters.account
            ? { account: convert("account", filters.account) }
            : {}),
        ...(filters.accounts
            ? { accounts: filters.accounts.map((id) => convert("account", id)) }
            : {}),
    };
};
export const privateTransactionFilters = <T extends TransactionSelection>(
    filters: T,
): T => filterIdentifiers(filters, fromPublicId);
export const publicTransactionFilters = <T extends TransactionSelection>(
    filters: T,
): T => filterIdentifiers(filters, toPublicId);

/** Converts related-record references attached to cash-flow groups. */
export const publicCashFlow = (flow: CashFlow): CashFlow => {
    const amounts = (rows: CashFlow["sources"]) =>
        rows.map((row) => ({
            ...row,
            ...(row.links
                ? {
                      links: {
                          accounts: row.links.accounts.map(publicRecordLink),
                          sources: row.links.sources.map(publicRecordLink),
                      },
                  }
                : {}),
        }));

    return {
        ...flow,
        sources: amounts(flow.sources),
        categories: amounts(flow.categories),
    };
};
