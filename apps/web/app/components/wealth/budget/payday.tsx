"use client";
import type { AllocationPlan } from "@repo/database/budget/allocation-types";
import { paydayPlan } from "@repo/database/budget/allocations";
import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import { IconArrowRight } from "@tabler/icons-react";
import { type ReactNode, useState } from "react";
import { money } from "@/lib/wealth/format";
import { ListSelectField } from "../forms/select-field";
import { AccountLabel } from "../shared/account-label";
import { Section, SectionContent, SectionHeader } from "../shared/section";
import { TextLink } from "../shared/text-link";
import { ToneBadge } from "../shared/visuals";

export function BudgetPayday({
    plan,
    heading,
}: {
    plan: AllocationPlan;
    heading: ReactNode;
}) {
    const incomes = plan.entries.filter(
        (e) =>
            e.active &&
            e.direction === "income" &&
            e.currency === "AUD" &&
            !e.issue &&
            (e.amount ?? 0) > 0,
    );
    const [selected, setSelected] = useState("");
    const active = incomes.find((e) => e.id === selected) ?? incomes[0];
    const payday = active ? paydayPlan(plan, active.id) : null;
    const receiving = plan.accounts.find(
        (a) => a.id === active?.accountId && a.currency === "AUD",
    );
    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>
            <SectionContent>
                {!payday ? (
                    <p className="text-kumo-subtle text-sm">
                        Add take-home pay or rental income to build your
                        transfer plan.{" "}
                        <TextLink href="/income">Configure income</TextLink>.
                    </p>
                ) : (
                    <>
                        <div className="flex flex-wrap items-end justify-between gap-4">
                            <ListSelectField
                                label="For each payment from"
                                value={active.id}
                                onValueChange={(v) => setSelected(v ?? "")}
                                items={incomes.map((e) => ({
                                    value: e.id,
                                    label: e.name,
                                }))}
                                containerClassName="min-w-52 flex-1 sm:max-w-sm"
                            />
                            <div className="text-right">
                                <p className="text-kumo-subtle text-sm">
                                    {PLAN_FREQUENCIES[active.frequency]} income
                                </p>
                                <p className="mt-1 font-semibold text-2xl tabular-nums">
                                    {money(active.amount ?? 0)}
                                </p>
                            </div>
                        </div>
                        <p className="flex items-center gap-2 text-sm">
                            {receiving ? (
                                <>
                                    Arrives in{" "}
                                    <AccountLabel
                                        name={receiving.name}
                                        logo={receiving.institutionLogo}
                                    />
                                </>
                            ) : (
                                <TextLink href={active.href}>
                                    Set the receiving account
                                </TextLink>
                            )}
                        </p>
                        {payday.issues.length > 0 && (
                            <div className="space-y-1 rounded-lg bg-amber-500/10 p-3 text-amber-800 text-sm leading-6 dark:text-amber-200">
                                {payday.issues.map((issue) => (
                                    <p key={issue}>{issue}</p>
                                ))}
                            </div>
                        )}
                        <div className="divide-y divide-kumo-line">
                            {payday.destinations.map((destination) => (
                                <div
                                    key={destination.accountId ?? "unassigned"}
                                    className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto]"
                                >
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <IconArrowRight className="size-4 text-kumo-subtle" />
                                            <p className="font-medium">
                                                {destination.accountId ? (
                                                    <AccountLabel
                                                        name={
                                                            destination.accountName
                                                        }
                                                        logo={
                                                            plan.accounts.find(
                                                                (account) =>
                                                                    account.id ===
                                                                    destination.accountId,
                                                            )?.institutionLogo
                                                        }
                                                    />
                                                ) : (
                                                    destination.accountName
                                                )}
                                            </p>
                                            <ToneBadge
                                                tone={
                                                    !destination.accountId
                                                        ? "amber"
                                                        : destination.accountId ===
                                                            receiving?.id
                                                          ? "green"
                                                          : "blue"
                                                }
                                            >
                                                {!destination.accountId
                                                    ? "Assign account"
                                                    : destination.accountId ===
                                                        receiving?.id
                                                      ? "Keep here"
                                                      : "Transfer"}
                                            </ToneBadge>
                                        </div>
                                        <p className="mt-2 pl-6 text-kumo-subtle text-sm">
                                            {destination.items
                                                .map(
                                                    (i) =>
                                                        `${i.name} ${money(i.amount)}`,
                                                )
                                                .join(" · ")}
                                        </p>
                                    </div>
                                    <p className="pl-6 font-semibold tabular-nums sm:pl-0">
                                        {money(destination.amount)}
                                    </p>
                                </div>
                            ))}
                        </div>
                        <div className="flex flex-wrap justify-between gap-3 border-kumo-line border-t pt-4 text-sm">
                            <span>
                                {payday.unallocated === null
                                    ? "Complete your funding setup"
                                    : (payday.unallocated ?? 0) < 0
                                      ? "More than this payment covers"
                                      : "Still unallocated from this payment"}
                            </span>
                            <strong
                                className={`tabular-nums ${(payday.unallocated ?? 0) < 0 ? "text-amber-700 dark:text-amber-300" : ""}`}
                            >
                                {payday.unallocated === null
                                    ? "Needs review"
                                    : money(Math.abs(payday.unallocated))}
                            </strong>
                        </div>
                        <p className="text-kumo-subtle text-sm leading-6">
                            Suggested transfers only. This does not send money
                            or assume a standing order exists. Weekly and
                            fortnightly months vary;{" "}
                            <TextLink href="/bills">
                                check your bills calendar
                            </TextLink>{" "}
                            before scheduling transfers.
                        </p>
                    </>
                )}
            </SectionContent>
        </Section>
    );
}
