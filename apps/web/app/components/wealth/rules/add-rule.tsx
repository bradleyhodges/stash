"use client";

import type { JSX } from "react";
import { RuleDialog } from "./rule-dialog";
import { useRules } from "./rules-provider";

export const AddRule = (): JSX.Element | null => {
    const query = useRules();

    return query.data ? (
        <RuleDialog categories={query.data.categories} />
    ) : null;
};
