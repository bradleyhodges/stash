import { z } from "zod";

export const MAX_RULE_CONDITIONS = 20;
// The database contract counts UTF-16 units, while Zod 4.6 string limits count code points.
const phraseSchema = z
    .string()
    .trim()
    .refine((phrase) => phrase.length >= 2 && phrase.length <= 160, {
        message: "Use between 2 and 160 characters per phrase",
    });

/** Alternatives are OR groups; every literal phrase within a group must match. */
export const ruleConditionsSchema = z
    .array(z.array(phraseSchema).min(1).max(MAX_RULE_CONDITIONS))
    .min(1)
    .max(MAX_RULE_CONDITIONS)
    .refine(
        (groups) =>
            groups.reduce((total, group) => total + group.length, 0) <=
            MAX_RULE_CONDITIONS,
        `Use at most ${MAX_RULE_CONDITIONS} phrases`,
    );

interface RuleConditions {
    pattern: string;
    conditions?: string[][] | null;
}

/** Legacy rows use their pattern. Invalid explicit data must never broaden a rule. */
export function readRuleConditions(
    value: unknown,
    pattern: string,
): string[][] {
    // Historical SQL callers used PostgreSQL character counts; preserve those literal patterns.
    if (value == null) return pattern ? [[pattern]] : [];
    const parsed = ruleConditionsSchema.safeParse(value);

    return parsed.success ? parsed.data : [];
}

/** Match case-insensitive literal substrings across merchant and description text. */
export function matchesRuleConditions(
    text: string,
    rule: RuleConditions,
): boolean {
    const haystack = text.toLocaleLowerCase("en-AU");

    return readRuleConditions(rule.conditions, rule.pattern).some((group) =>
        group.every((phrase) =>
            haystack.includes(phrase.toLocaleLowerCase("en-AU")),
        ),
    );
}

/** Parentheses make mixed AND/OR groups unambiguous in compact rule summaries. */
export function formatRuleConditions(rule: RuleConditions): string {
    const groups = readRuleConditions(rule.conditions, rule.pattern);

    return groups
        .map((group) => {
            const label = group.map((phrase) => `“${phrase}”`).join(" AND ");

            return groups.length > 1 && group.length > 1 ? `(${label})` : label;
        })
        .join(" OR ");
}
