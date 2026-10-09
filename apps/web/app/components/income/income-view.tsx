"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import { useState } from "react";
import { useIncome, useIncomeCommand } from "@/lib/income/client";
import type { IncomeCommand } from "@/lib/income/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { CollectionFooter } from "../wealth/collection-footer";
import { EntryDialog } from "../wealth/form";
import { InfoPopover } from "../wealth/info-popover";
import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
    Status,
    TextLink,
    Workspace,
} from "../wealth/workspace";
import { EmploymentForm, payFrequencies } from "./employment-form";
import { Receipts } from "./receipts";
import { RentalForm } from "./rental-form";
import { IncomeRuleForm } from "./rules";
import { StripeSection } from "./stripe-section";

function Archive({
    action,
    id,
    name,
}: {
    action: "employment.archive" | "rental.archive" | "rule.archive";
    id: string;
    name: string;
}) {
    const save = useIncomeCommand();
    return (
        <EntryDialog
            title="Archive record"
            description="Remove this record from your active configuration. Previously imported transactions remain available."
            trigger={<Button variant="ghost">Archive</Button>}
            submitLabel="Archive"
            onSubmit={(_, requestId) =>
                save({ action, id, requestId } as IncomeCommand)
            }
        >
            <p className="text-sm">{name}</p>
        </EntryDialog>
    );
}

const sections = {
    employment: "Employment",
    rental: "Rental income",
    receipts: "Receipts",
    rules: "Matching rules",
    stripe: "Stripe",
};
export function IncomeView() {
    const [section, setSection] = useState<keyof typeof sections>("employment");
    const [page, setPage] = useState(1);
    const query = useIncome(page, section === "stripe");
    const state = query.data;
    const collection = {
        employment: "employments",
        rental: "rentals",
        receipts: null,
        rules: "rules",
        stripe: "stripeConnections",
    } as const;
    const pageInfo =
        state && section !== "receipts"
            ? state.pagination[collection[section]]
            : null;
    return (
        <Workspace
            title="Income"
            description="See where your money comes from. Set up your employment and rentals, then connect incoming payments to the right source."
            actions={
                <InfoPopover title="Income tracking">
                    Start by adding an employer or rental agreement. Next,
                    create a matching rule from a receipt to recognise future
                    payments. Review Receipts to check what actually arrived;
                    expected pay and rent are configuration, not received
                    income.
                </InfoPopover>
            }
        >
            {state && query.error && (
                <Notice>
                    The latest income refresh failed. Showing the last loaded
                    records.{" "}
                    <Button
                        variant="ghost"
                        onClick={() => void query.refetch()}
                    >
                        Retry
                    </Button>
                </Notice>
            )}
            {state && (
                <Metrics
                    items={[
                        {
                            label: "Employment records",
                            value: state.pagination.employments.total,
                            detail: "Salary and pay-cycle settings",
                        },
                        {
                            label: "Rental agreements",
                            value: state.pagination.rentals.total,
                            detail: "Expected rent from linked properties",
                        },
                        {
                            label: "Matching rules",
                            value: state.pagination.rules.total,
                            detail: "Manage automatic payment attribution",
                            help: "Rules identify the employment or rental agreement a receipt belongs to. When more than one rule matches, the receipt needs review. Manual assignments take precedence.",
                        },
                    ]}
                />
            )}
            <Tabs
                value={section}
                onValueChange={(value) => {
                    setSection(value as keyof typeof sections);
                    setPage(1);
                }}
                className="min-w-0 gap-5"
            >
                <div className="overflow-x-auto overflow-y-hidden border-kumo-line border-b pb-1">
                    <TabsList
                        aria-label="Income sections"
                        variant="line"
                        className="h-11 w-max min-w-full justify-start gap-5 rounded-none px-0"
                    >
                        {Object.entries(sections).map(([key, label]) => (
                            <TabsTrigger
                                key={key}
                                value={key}
                                className="h-full flex-none rounded-none px-1 after:bg-primary data-active:text-primary"
                            >
                                {label}
                                {key === "employment" && state
                                    ? ` (${state.pagination.employments.total})`
                                    : key === "rental" && state
                                      ? ` (${state.pagination.rentals.total})`
                                      : ""}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </div>
                <TabsContent
                    key={section}
                    value={section}
                    className="space-y-5"
                >
                    {!state ? (
                        <LoadState
                            error={query.error}
                            retry={() => void query.refetch()}
                        />
                    ) : (
                        <>
                            {section === "employment" && (
                                <Section
                                    title="Your employment"
                                    description="Expected salary and take-home pay are separate from the receipts that actually arrive."
                                    help="Add one record for each job. Enter gross annual base pay and, if known, the net amount received per pay cycle. Matching rules link actual bank deposits to that employer."
                                    actions={<EmploymentForm state={state} />}
                                >
                                    {state.employments.length ? (
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>
                                                        Employer
                                                    </TableHead>
                                                    <TableHead>
                                                        Pay cycle
                                                    </TableHead>
                                                    <TableHead className="text-right">
                                                        Annual salary
                                                    </TableHead>
                                                    <TableHead className="text-right">
                                                        Take-home per cycle
                                                    </TableHead>
                                                    <TableHead>
                                                        <span className="sr-only">
                                                            Actions
                                                        </span>
                                                    </TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {state.employments.map(
                                                    (row) => (
                                                        <TableRow key={row.id}>
                                                            <TableCell>
                                                                <div className="font-medium">
                                                                    {row.employerName ??
                                                                        "Employer not set"}
                                                                </div>
                                                                <div className="mt-1 text-kumo-subtle text-xs">
                                                                    Since{" "}
                                                                    {dateLabel(
                                                                        row.startDate,
                                                                    )}{" "}
                                                                    ·{" "}
                                                                    {row.status.replaceAll(
                                                                        "_",
                                                                        " ",
                                                                    )}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell>
                                                                {
                                                                    payFrequencies[
                                                                        row
                                                                            .payFrequency
                                                                    ]
                                                                }
                                                            </TableCell>
                                                            <TableCell className="text-right tabular-nums">
                                                                {row.annualSalary ===
                                                                null
                                                                    ? "Not set"
                                                                    : money(
                                                                          row.annualSalary,
                                                                          row.currency,
                                                                      )}
                                                            </TableCell>
                                                            <TableCell className="text-right tabular-nums">
                                                                {row.netPay ===
                                                                null
                                                                    ? "Not set"
                                                                    : money(
                                                                          row.netPay,
                                                                          row.currency,
                                                                      )}
                                                            </TableCell>
                                                            <TableCell>
                                                                <div className="flex justify-end gap-1">
                                                                    <EmploymentForm
                                                                        state={
                                                                            state
                                                                        }
                                                                        employment={
                                                                            row
                                                                        }
                                                                    />
                                                                    <Archive
                                                                        action="employment.archive"
                                                                        id={
                                                                            row.id
                                                                        }
                                                                        name={
                                                                            row.employerName ??
                                                                            "Employment"
                                                                        }
                                                                    />
                                                                </div>
                                                            </TableCell>
                                                        </TableRow>
                                                    ),
                                                )}
                                            </TableBody>
                                        </Table>
                                    ) : (
                                        <EmptyState
                                            title="Add your first employer"
                                            description="Record the pay cycle, salary and receiving account. Then add a matching rule so Stash can recognise salary deposits."
                                        />
                                    )}
                                    <p className="mt-4 text-kumo-subtle text-sm">
                                        Explore estimated take-home pay in{" "}
                                        <TextLink href="/planning">
                                            Planning & tax
                                        </TextLink>
                                        .
                                    </p>
                                </Section>
                            )}
                            {section === "rental" && (
                                <Section
                                    title="Rental income"
                                    description="Link rental agreements to the properties you track in Stash."
                                    actions={<RentalForm state={state} />}
                                >
                                    {state.rentals.length ? (
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>
                                                        Agreement
                                                    </TableHead>
                                                    <TableHead>
                                                        Property
                                                    </TableHead>
                                                    <TableHead>
                                                        Next due
                                                    </TableHead>
                                                    <TableHead className="text-right">
                                                        Expected rent
                                                    </TableHead>
                                                    <TableHead>
                                                        <span className="sr-only">
                                                            Actions
                                                        </span>
                                                    </TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {state.rentals.map((row) => (
                                                    <TableRow key={row.id}>
                                                        <TableCell className="font-medium">
                                                            {row.name}
                                                        </TableCell>
                                                        <TableCell>
                                                            {row.propertyName}
                                                        </TableCell>
                                                        <TableCell>
                                                            {dateLabel(
                                                                row.nextDue,
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="text-right tabular-nums">
                                                            {money(
                                                                row.amount,
                                                                row.currency,
                                                            )}{" "}
                                                            / {row.frequency}
                                                        </TableCell>
                                                        <TableCell>
                                                            <div className="flex justify-end gap-1">
                                                                <RentalForm
                                                                    state={
                                                                        state
                                                                    }
                                                                    rental={row}
                                                                />
                                                                <Archive
                                                                    action="rental.archive"
                                                                    id={row.id}
                                                                    name={
                                                                        row.name
                                                                    }
                                                                />
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    ) : (
                                        <EmptyState
                                            title="Keep rent connected to your property"
                                            description="Add the agreement, payment frequency and expected amount, then match bank or Stripe receipts to it."
                                        />
                                    )}
                                    {!state.properties.length && (
                                        <TextLink href="/property">
                                            Add a property to start tracking its
                                            rental income
                                        </TextLink>
                                    )}
                                </Section>
                            )}
                            {section === "receipts" && (
                                <Receipts state={state} />
                            )}
                            {section === "rules" && (
                                <Section
                                    title="Automatic attribution"
                                    description="Match salary and rent using a description, Stripe customer ID or metadata. Manual tags always take precedence."
                                    actions={<IncomeRuleForm state={state} />}
                                >
                                    {state.rules.length ? (
                                        <div className="divide-y divide-kumo-line">
                                            {state.rules.map((row) => (
                                                <div
                                                    key={row.id}
                                                    className="flex flex-wrap justify-between gap-4 py-4"
                                                >
                                                    <div>
                                                        <div className="font-medium text-sm">
                                                            {row.name}
                                                        </div>
                                                        <p className="mt-1 text-kumo-subtle text-xs">
                                                            {row.provider ===
                                                            "bank"
                                                                ? "Bank"
                                                                : "Stripe"}{" "}
                                                            ·{" "}
                                                            {row.field ===
                                                            "metadata"
                                                                ? `metadata ${row.metadataKey}`
                                                                : row.field ===
                                                                    "customerId"
                                                                  ? "customer ID"
                                                                  : "description"}{" "}
                                                            {row.match ===
                                                            "exact"
                                                                ? "equals"
                                                                : "contains"}{" "}
                                                            “{row.pattern}”
                                                        </p>
                                                        <div className="mt-2">
                                                            <Status
                                                                tone={
                                                                    row.enabled
                                                                        ? "good"
                                                                        : "neutral"
                                                                }
                                                            >
                                                                {row.enabled
                                                                    ? "Enabled"
                                                                    : "Paused"}
                                                            </Status>
                                                        </div>
                                                    </div>
                                                    <div className="flex gap-1">
                                                        <IncomeRuleForm
                                                            state={state}
                                                            rule={row}
                                                        />
                                                        <Archive
                                                            action="rule.archive"
                                                            id={row.id}
                                                            name={row.name}
                                                        />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <EmptyState
                                            title="Recognise income as it arrives"
                                            description="Create a rule here or start with an existing receipt. Use a distinctive employer reference or a Stripe customer ID for precise matching."
                                        />
                                    )}
                                </Section>
                            )}
                            {section === "stripe" && (
                                <StripeSection state={state} />
                            )}
                            {pageInfo && (
                                <CollectionFooter
                                    page={pageInfo.page}
                                    total={pageInfo.total}
                                    hasMore={pageInfo.hasMore}
                                    onPage={setPage}
                                />
                            )}
                        </>
                    )}
                </TabsContent>
            </Tabs>
        </Workspace>
    );
}
