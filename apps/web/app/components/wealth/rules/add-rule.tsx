"use client";

import { RuleDialog } from "./rule-dialog";
import { useRules } from "./rules-provider";

export function AddRule() {
    const query = useRules();

    return query.data ? (
        <RuleDialog categories={query.data.categories} />
    ) : null;
}
