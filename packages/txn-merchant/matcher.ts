import { decimal } from "./money.ts";
import { compileRegex } from "./regex.ts";
import { type Rule, ruleSchema } from "./schema.ts";

/** Provider-neutral input. Amount.value is an absolute decimal in major units. */
export interface TransactionInput {
    description?: string | null;
    amount?: {
        value?: string | number | null;
        currency?: string | null;
    } | null;
    debit?: boolean | null;
}
export type MatchResult =
    | { status: "matched"; rule: Rule }
    | { status: "unmatched" }
    | { status: "ambiguous"; ruleIds: string[] };

interface MatchInput {
    text: string | undefined;
    foldedText: string | undefined;
    currency: string | undefined;
    value: bigint | null;
    debit: boolean | null | undefined;
}

interface CompiledRule {
    rule: Rule;
    matches: (input: MatchInput) => boolean;
}

/** Normalizes Unicode and whitespace before evaluating a literal or regular expression. */
const normalize = (text: string, caseSensitive = false): string => {
    const result = text.normalize("NFKC").replace(/\s+/gu, " ").trim();

    return caseSensitive ? result : result.toLowerCase();
};

/** Treats singular and plural literal conditions as the same list operation. */
const list = (value: string | string[] | undefined): string[] => {
    return value === undefined
        ? []
        : typeof value === "string"
          ? [value]
          : value;
};

/** Compiles validated comparisons once for all transactions evaluated under the catalogue. */
const compile = (rule: Rule): CompiledRule["matches"] => {
    const d = rule.match.description;
    const clean = (value: string) => normalize(value, d?.case_sensitive);
    const eq = d?.eq === undefined ? undefined : clean(d.eq);
    const contains = list(d?.contains).map(clean);
    const excludes = list(d?.not_contains).map(clean);
    const regex = d?.regex === undefined ? undefined : compileRegex(d.regex);
    const a = rule.match.amount;
    const comparisons = (["eq", "gt", "gte", "lt", "lte"] as const).flatMap(
        (op) => {
            const value = a?.[op];
            if (value === undefined) return [];
            const parsed = decimal(value);
            if (parsed === null) throw new Error("Invalid compiled decimal");

            return [{ op, value: parsed }];
        },
    );

    return ({ text, foldedText, debit, currency, value }) => {
        if (rule.match.debit !== undefined && debit !== rule.match.debit)
            return false;
        if (d) {
            const candidate = d.case_sensitive ? text : foldedText;
            if (!candidate || (eq !== undefined && candidate !== eq))
                return false;
            if (
                !contains.every((part) => candidate.includes(part)) ||
                excludes.some((part) => candidate.includes(part))
            )
                return false;
            if (regex && (!text || !regex.test(text))) return false;
        }
        if (a?.currency) {
            if (
                !currency ||
                (a.currency.eq && currency !== a.currency.eq) ||
                (a.currency.in && !a.currency.in.includes(currency))
            )
                return false;
        }
        if (comparisons.length) {
            if (value === null) return false;
            for (const c of comparisons) {
                if (
                    (c.op === "eq" && value !== c.value) ||
                    (c.op === "gt" && value <= c.value) ||
                    (c.op === "gte" && value < c.value) ||
                    (c.op === "lt" && value >= c.value) ||
                    (c.op === "lte" && value > c.value)
                )
                    return false;
            }
        }

        return true;
    };
};

/**
 * Validates and compiles a catalogue into a deterministic transaction matcher.
 *
 * @param source - The rules to validate and compile.
 * @returns A matcher that reports equal-priority rules as ambiguous.
 */
export const createMatcher = (
    source: readonly unknown[],
): ((input: TransactionInput) => MatchResult) => {
    if (source.length > 10000) throw new Error("Catalogue exceeds 10000 rules");
    const rules = source.map((value) => ruleSchema.parse(value));
    if (new Set(rules.map((rule) => rule.id)).size !== rules.length)
        throw new Error("Duplicate rule ID");
    // Index required equality tests without changing the meaning of the rest of a rule
    const exact = new Map<string, CompiledRule[]>();
    const folded = new Map<string, CompiledRule[]>();
    const remaining: CompiledRule[] = [];
    const ordered = rules.sort(
        (a, b) => b.priority - a.priority || a.id.localeCompare(b.id),
    );
    for (const rule of ordered) {
        const entry = { rule, matches: compile(rule) };
        const description = rule.match.description;
        if (description?.eq === undefined) {
            remaining.push(entry);
            continue;
        }

        const index = description.case_sensitive ? exact : folded;
        const key = normalize(description.eq, description.case_sensitive);
        const candidates = index.get(key);
        if (candidates) candidates.push(entry);
        else index.set(key, [entry]);
    }

    return (input) => {
        if (!input || typeof input !== "object" || Array.isArray(input))
            return { status: "unmatched" };

        // Normalize each bounded field once, including the original case for regex predicates
        const rawCurrency = input.amount?.currency;
        const description = input.description;
        const text =
            typeof description === "string" && description.length <= 4096
                ? normalize(description, true)
                : undefined;
        const normalized: MatchInput = {
            text,
            foldedText: text?.toLowerCase(),
            currency:
                typeof rawCurrency === "string" && rawCurrency.length === 3
                    ? rawCurrency.toUpperCase()
                    : undefined,
            value: decimal(input.amount?.value),
            debit: input.debit,
        };
        const candidateGroups = [
            remaining,
            normalized.text ? exact.get(normalized.text) : undefined,
            normalized.foldedText
                ? folded.get(normalized.foldedText)
                : undefined,
        ];

        // Each group is priority-ordered, so lower-priority rules can stop while ties accumulate across groups
        let winner: Rule | undefined;
        const ids: string[] = [];
        for (const candidates of candidateGroups) {
            if (!candidates) continue;
            for (const entry of candidates) {
                if (winner && entry.rule.priority < winner.priority) break;
                if (!entry.matches(normalized)) continue;
                if (!winner || entry.rule.priority > winner.priority) {
                    winner = entry.rule;
                    ids.length = 0;
                }

                ids.push(entry.rule.id);
            }
        }
        if (ids.length > 1) return { status: "ambiguous", ruleIds: ids.sort() };

        return winner
            ? { status: "matched", rule: winner }
            : { status: "unmatched" };
    };
};
