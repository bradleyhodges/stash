"use client";

import type { JSX } from "react";
import { RecordsSample } from "@/app/components/loading/records";
import { EmptyState } from "../shared/empty-state";
import { LoadState, RefreshNotice } from "../shared/load-state";
import { RuleDialog } from "./rule-dialog";
import { useRules } from "./rules-provider";
import { RulesTable } from "./rules-table";

export const RulesContent = (): JSX.Element => {
    const query = useRules();
    if (!query.data)
        return (
            <LoadState
                label="Loading transaction rules…"
                error={query.error}
                retry={() => void query.refetch()}
            >
                <RecordsSample />
            </LoadState>
        );

    return (
        <>
            <RefreshNotice
                error={query.error}
                isFetching={query.isFetching}
                retry={() => void query.refetch()}
            />

            {query.data.rules.length ? (
                <RulesTable
                    rules={query.data.rules}
                    categories={query.data.categories}
                />
            ) : (
                <EmptyState
                    title="Make your first rule"
                    description="For example, match your electricity provider's name to Utilities. Rules also apply when new transactions arrive."
                    action={<RuleDialog categories={query.data.categories} />}
                />
            )}
        </>
    );
};
