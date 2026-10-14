"use client";

import { useState } from "react";
import { usePayeeSearch, usePayees } from "@/lib/wealth/payees";
import { Field } from "../forms/field";
import { ListSelectField } from "../forms/select-field";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import { LoadState } from "../shared/load-state";
import { Section, SectionContent } from "../shared/section";
import {
    DeletePayeeDialog,
    PayeeDialog,
    PayeeStatusDialog,
} from "./payee-dialog";

export function PayeesContent() {
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<"active" | "archived" | "all">(
        "active",
    );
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
                        if (
                            value === "active" ||
                            value === "archived" ||
                            value === "all"
                        ) {
                            setStatus(value);
                            setPage(1);
                        }
                    }}
                    items={[
                        { value: "active", label: "Active payees" },
                        { value: "archived", label: "Archived payees" },
                        { value: "all", label: "All payees" },
                    ]}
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
                                <ul className="divide-y divide-kumo-line">
                                    {query.data.payees.map((payee) => (
                                        <li
                                            key={payee.id}
                                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5"
                                        >
                                            <div className="min-w-0 flex-1 basis-48">
                                                <p className="wrap-break-word font-medium">
                                                    {payee.name}
                                                </p>
                                                <p className="mt-1 text-kumo-subtle text-sm">
                                                    {payee.budgetItemCount}{" "}
                                                    {payee.budgetItemCount === 1
                                                        ? "budget item"
                                                        : "budget items"}
                                                    {payee.archivedAt
                                                        ? " · Archived"
                                                        : ""}
                                                </p>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                <PayeeDialog payee={payee} />
                                                <PayeeStatusDialog
                                                    payee={payee}
                                                />
                                                <DeletePayeeDialog
                                                    payee={payee}
                                                />
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <EmptyState
                                    title={
                                        search
                                            ? "No matching payees"
                                            : status === "archived"
                                              ? "No archived payees"
                                              : "No payees yet"
                                    }
                                    description={
                                        search
                                            ? "Try a different name or change the status filter."
                                            : status === "archived"
                                              ? "Payees you archive will appear here. Their existing budget links are kept."
                                              : "Add a payee here, or enter a new name when editing your budget."
                                    }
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
}
