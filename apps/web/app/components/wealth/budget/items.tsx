"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { type ReactNode, useState } from "react";
import { CollectionFooter } from "../collection-footer";
import { EmptyState } from "../shared/empty-state";
import { Section, SectionContent, SectionHeader } from "../shared/section";
import { TextLink } from "../shared/text-link";
import { ToneBadge } from "../wealth-visuals";
import { BudgetFilters, type BudgetItemFilters } from "./item-filters";
import { BudgetItemRow } from "./item-row";
import { useBudgetPagePlan } from "./plan-provider";

const initialFilters: BudgetItemFilters = {
    search: "",
    source: "all",
    category: "all",
    account: "all",
};

export function BudgetItems({ heading }: { heading: ReactNode }) {
    const { data } = useBudgetPagePlan();
    const [filters, setFilters] = useState(initialFilters);
    const [page, setPage] = useState(1);
    if (!data) return null;
    const entries = data.entries.filter(
        (entry) => !entry.endDate || entry.endDate >= data.asOf,
    );
    const { search, source, category, account } = filters;
    const filtered = entries.filter(
        (entry) =>
            (source === "all" || entry.source === source) &&
            (category === "all" || entry.category === category) &&
            (account === "all" ||
                (account === "unassigned"
                    ? !data.accounts.some((item) => item.id === entry.accountId)
                    : entry.accountId === account)) &&
            `${entry.name} ${entry.detail} ${entry.category} ${entry.merchant} ${data.accounts.find((item) => item.id === entry.accountId)?.name ?? ""}`
                .toLocaleLowerCase()
                .includes(search.trim().toLocaleLowerCase()),
    );
    const visible = filtered.slice((page - 1) * 50, page * 50);
    const hasFilters =
        search !== "" ||
        source !== "all" ||
        category !== "all" ||
        account !== "all";
    const reset = () => {
        setFilters(initialFilters);
        setPage(1);
    };
    const linkedCount = entries.filter(
        (entry) => entry.source !== "budget",
    ).length;
    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>
            <SectionContent className="space-y-0 p-0 sm:p-0">
                <div className="flex flex-wrap items-center gap-3 border-kumo-line border-b px-4 py-3 text-sm">
                    <ToneBadge tone="blue">
                        {linkedCount} linked{" "}
                        {linkedCount === 1 ? "source" : "sources"}
                    </ToneBadge>
                    <span className="text-kumo-subtle">
                        Manage <TextLink href="/income">income</TextLink> or{" "}
                        <TextLink href="/liabilities">loan repayments</TextLink>{" "}
                        at the source.
                    </span>
                </div>
                <BudgetFilters
                    filters={filters}
                    entries={entries}
                    accounts={data.accounts}
                    count={filtered.length}
                    hasFilters={hasFilters}
                    onChange={(field, value) => {
                        setFilters((current) => ({
                            ...current,
                            [field]: value,
                        }));
                        setPage(1);
                    }}
                    onReset={reset}
                />
                {visible.length ? (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Income or commitment</TableHead>
                                <TableHead>Category</TableHead>
                                <TableHead>Account</TableHead>
                                <TableHead className="text-right">
                                    Each payment
                                </TableHead>
                                <TableHead className="text-right">
                                    Monthly average
                                </TableHead>
                                <TableHead>
                                    <span className="sr-only">Manage</span>
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {visible.map((entry) => (
                                <BudgetItemRow
                                    key={entry.id}
                                    entry={entry}
                                    plan={data}
                                />
                            ))}
                        </TableBody>
                    </Table>
                ) : (
                    <EmptyState
                        title={
                            hasFilters
                                ? "No matching items"
                                : "Bring your money into view"
                        }
                        description={
                            hasFilters
                                ? "Try another name or source. The summary still includes your entire current plan."
                                : "Set up employment and rental income in Income, add loans in Liabilities, then budget for everyday costs here."
                        }
                        action={
                            hasFilters ? (
                                <Button variant="secondary" onClick={reset}>
                                    Clear filters
                                </Button>
                            ) : (
                                <TextLink href="/income">
                                    Set up your income
                                </TextLink>
                            )
                        }
                    />
                )}
                <CollectionFooter
                    page={page}
                    visible={visible.length}
                    total={filtered.length}
                    hasMore={page * 50 < filtered.length}
                    onPage={setPage}
                />
            </SectionContent>
        </Section>
    );
}
