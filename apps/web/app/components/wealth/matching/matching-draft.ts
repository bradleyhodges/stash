import { billRuleInput } from "@repo/database/budget-matching/inputs";
import { billMerchantNames } from "@repo/database/budget-matching/matcher";
import type { BillMatchingRule } from "@repo/shared/budget-matching/types";

export interface MatchingDraft {
    rule: BillMatchingRule;
    merchant: boolean;
    amount: boolean;
    frequency: boolean;
    keywords: boolean;
    merchantLabel: string;
    merchantNames: string[];
}

export const matchingDraft = (
    rule: BillMatchingRule,
    merchantLabel: string = "",
): MatchingDraft => {
    return {
        rule,
        merchant: Boolean(rule.merchantId || billMerchantNames(rule).length),
        amount: rule.amount !== null,
        frequency: rule.intervalDays !== null,
        keywords: rule.descriptionKeywords.length > 0,
        merchantLabel:
            merchantLabel || rule.merchantName || "Selected merchant",
        merchantNames: billMerchantNames(rule),
    };
};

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
    };
};
