import { billRuleInput } from "@repo/database/budget-matching/inputs";
import { billMerchantNames } from "@repo/database/budget-matching/matcher";
import type { BillMatchingRule } from "@repo/shared/budget-matching/types";

const LEGACY_MERCHANT_SEPARATOR = " / ";

export interface MatchingDraft {
    rule: BillMatchingRule;
    merchant: boolean;
    amount: boolean;
    frequency: boolean;
    keywords: boolean;
    transfersOnly: boolean;
    fromAccounts: boolean;
    toAccounts: boolean;
    merchantLabel: string;
    merchantNames: string[];
}

/** Restores each condition toggle from its saved value when opening a rule. */
export const matchingDraft = (
    rule: BillMatchingRule,
    merchantLabel: string = "",
): MatchingDraft => {
    // Older rules may contain a joined list in either saved merchant field.
    const merchantNames = billMerchantNames({
        merchantName: null,
        merchantNames: [
            rule.merchantName,
            ...(rule.merchantNames ?? []),
        ].flatMap((name) => name?.split(LEGACY_MERCHANT_SEPARATOR) ?? []),
    });
    const selectedMerchant = [merchantLabel, rule.merchantName].find(
        (name) => name && !name.includes(LEGACY_MERCHANT_SEPARATOR),
    );

    return {
        rule,
        merchant: Boolean(rule.merchantId || merchantNames.length),
        amount: rule.amount !== null,
        frequency: rule.intervalDays !== null,
        keywords: rule.descriptionKeywords.length > 0,
        transfersOnly: rule.transfersOnly === true,
        fromAccounts: Boolean(rule.fromAccountIds?.length),
        toAccounts: Boolean(rule.toAccountIds?.length),
        merchantLabel: selectedMerchant ?? "Selected merchant",
        merchantNames,
    };
};

/** Serializes enabled conditions, retaining empty enabled account lists for validation. */
export const draftRule = (draft: MatchingDraft): BillMatchingRule => {
    return {
        ...billRuleInput(draft.rule),
        merchantId: draft.merchant ? draft.rule.merchantId : null,
        merchantName: null,
        merchantNames: draft.merchant
            ? billMerchantNames({
                  merchantName: null,
                  merchantNames: draft.merchantNames,
              })
            : [],
        amount: draft.amount ? draft.rule.amount : null,
        amountTolerance: draft.amount ? draft.rule.amountTolerance : 0,
        intervalDays: draft.frequency ? draft.rule.intervalDays : null,
        intervalToleranceDays: draft.frequency
            ? draft.rule.intervalToleranceDays
            : 0,
        descriptionKeywords: draft.keywords
            ? draft.rule.descriptionKeywords
            : [],
        transfersOnly: draft.transfersOnly || undefined,
        fromAccountIds: draft.fromAccounts
            ? (draft.rule.fromAccountIds ?? [])
            : undefined,
        toAccountIds: draft.toAccounts
            ? (draft.rule.toAccountIds ?? [])
            : undefined,
    };
};
