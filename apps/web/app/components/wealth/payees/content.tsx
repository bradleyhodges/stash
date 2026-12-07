"use client";

import type { PayeeListInput } from "@repo/shared/payees/schemas";
import { type ReactElement, useState } from "react";
import { usePayeeSearch, usePayees } from "@/lib/wealth/payees";
import { Field } from "../forms/field";
import { ListSelectField } from "../forms/select-field";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import { LoadState } from "../shared/load-state";
import { Section, SectionContent } from "../shared/section";
import { DeletePayeeDialog, PayeeDialog, PayeeStatusDialog } from "./dialog";
import { MergePayeeDialog } from "./merge-dialog";

const STATUS_OPTIONS: { value: PayeeListInput["status"]; label: string }[] = [
    { value: "active", label: "Active payees" },
    { value: "archived", label: "Archived payees" },
    { value: "unused", label: "Unused payees" },
    { value: "all", label: "All payees" },
];

/** Searches the owner's payees and resets pagination when a filter changes. */
export const PayeesContent = (): ReactElement => {
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<PayeeListInput["status"]>("active");
    const [page, setPage] = useState(1);
    const query = usePayees({ search: usePayeeSearch(search), status, page });

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
                <Field
                    label="Search payees"
                    value={search}
                    onChange={(event) => {
                        setSearch(event.target.value);
                        setPage(1);
                    }}
                    maxLength={160}
                    containerClassName="min-w-48 flex-1"
                    type="search"
                />

                <ListSelectField
                    label="Show"
                    value={status}
                    onValueChange={(value) => {
                        const option = STATUS_OPTIONS.find(
                            (item) => item.value === value,
                        );
                        if (!option) return;

                        setStatus(option.value);
                        setPage(1);
                    }}
                    items={STATUS_OPTIONS}
                    containerClassName="w-48"
                />
            </div>

            {!query.data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    {query.error && (
                        <LoadState
                            error={query.error}
                            retry={() => void query.refetch()}
                        />
                    )}

                    <Section>
                        <SectionContent className="p-0!">
                            {query.data.payees.length ? (
                                <PayeeList payees={query.data.payees} />
                            ) : (
                                <PayeeEmptyState
                                    search={search}
                                    status={status}
                                />
                            )}

                            <CollectionFooter
                                {...query.data.pagination}
                                onPage={setPage}
                                hideOnSinglePage
                            />
                        </SectionContent>
                    </Section>
                </>
            )}
        </div>
    );
};

/** Lists current links and offers actions for the loaded payees. */
const PayeeList = ({
    payees,
}: {
    payees: NonNullable<ReturnType<typeof usePayees>["data"]>["payees"];
}): ReactElement => {
    return (
        <ul className="divide-y divide-kumo-line">
            {payees.map((payee) => (
                <li
                    key={payee.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5"
                >
                    <div className="min-w-0 flex-1 basis-48">
                        <p className="font-medium wrap-break-word">
                            {payee.name}
                        </p>

                        <p className="mt-1 text-sm text-kumo-subtle">
                            {payee.budgetItemCount}{" "}
                            {payee.budgetItemCount === 1
                                ? "budget item"
                                : "budget items"}
                            {payee.archivedAt ? " · Archived" : ""}
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <PayeeDialog payee={payee} />

                        <MergePayeeDialog payee={payee} />

                        <PayeeStatusDialog payee={payee} />

                        <DeletePayeeDialog payee={payee} />
                    </div>
                </li>
            ))}
        </ul>
    );
};

const PayeeEmptyState = ({
    search,
    status,
}: {
    search: string;
    status: PayeeListInput["status"];
}): ReactElement => {
    return (
        <EmptyState
            title={
                search
                    ? "No matching payees"
                    : status === "archived"
                      ? "No archived payees"
                      : status === "unused"
                        ? "No unused payees"
                        : "No payees yet"
            }
            description={
                search
                    ? "Try a different name or change the status filter."
                    : status === "archived"
                      ? "Payees you archive will appear here. Their existing budget links are kept."
                      : status === "unused"
                        ? "Every active payee is linked to a budget item."
                        : "Add a payee here, or enter a new name when editing your budget."
            }
        />
    );
};
