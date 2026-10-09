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
import { IconDeviceFloppy } from "@tabler/icons-react";
import { useRef, useState } from "react";
import { projectFire } from "@/lib/finance/fire";
import { boundedInteger, boundedNumber } from "@/lib/finance/validation";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { money, percent } from "@/lib/wealth/format";
import {
    DEFAULT_PLANNING_SETTINGS,
    type PlanningSettings,
} from "@/lib/wealth/types";
import { FormGrid, SelectField } from "./form";
import {
    PlanningChart,
    PlanningCheck,
    PlanningError,
    PlanningNumber,
    scenarioResult,
} from "./planning-common";
import { Metrics, Notice, Section, TextLink } from "./workspace";

export function PlanningFire() {
    const query = useWealth();
    const command = useWealthCommand();
    const plan = useBudgetPlan();
    const [cashFlowSource, setCashFlowSource] = useState("plan");
    const [manualSettings, setSettings] = useState<PlanningSettings>(
        DEFAULT_PLANNING_SETTINGS,
    );
    const settings =
        cashFlowSource === "plan" && plan.data
            ? {
                  ...manualSettings,
                  annualIncome: plan.data.annualIncome,
                  annualExpenses: plan.data.annualExpenses,
              }
            : manualSettings;
    const [portfolioSource, setPortfolioSource] = useState("manual");
    const [portfolio, setPortfolio] = useState(0);
    const [superBalance, setSuperBalance] = useState(0);
    const [superContribution, setSuperContribution] = useState(0);
    const [pending, setPending] = useState(false);
    const [saveMessage, setSaveMessage] = useState("");
    const [saveError, setSaveError] = useState<string | null>(null);
    const request = useRef<{ body: string; id: string } | null>(null);
    const update = <K extends keyof PlanningSettings>(
        key: K,
        value: PlanningSettings[K],
    ) => {
        setSettings((current) => ({ ...current, [key]: value }));
        setSaveMessage("");
    };
    const data = query.data;
    const { result, error } = scenarioResult(() => {
        if (
            cashFlowSource === "plan" &&
            (!plan.data || plan.data.incomplete || plan.error)
        )
            throw new RangeError(
                plan.error
                    ? "Your connected plan could not be refreshed. Try again or enter a scenario."
                    : plan.data?.incomplete
                      ? "Complete the missing amounts in Budget, or enter a scenario, before projecting your savings."
                      : "Loading your connected income and commitments…",
            );
        boundedNumber(settings.annualIncome, "Annual take-home income");
        boundedNumber(
            settings.expectedReturn,
            "Expected nominal return",
            -20,
            30,
        );
        boundedNumber(settings.inflation, "Inflation", 0, 20);
        boundedNumber(settings.withdrawalRate, "Withdrawal rate", 0.1, 20);
        boundedInteger(
            settings.retirementAge,
            "Target age",
            settings.currentAge,
            100,
        );
        if (
            portfolioSource === "tracked" &&
            (!data || data.summary.incomplete || query.error)
        )
            throw new RangeError(
                "The tracked portfolio is unavailable or incomplete. Enter an accessible portfolio amount to continue.",
            );
        return projectFire({
            accessiblePortfolio:
                portfolioSource === "tracked" && data
                    ? data.summary.investable
                    : portfolio,
            annualSaving: settings.annualIncome - settings.annualExpenses,
            annualExpenses: settings.annualExpenses,
            nominalReturn: settings.expectedReturn,
            inflation: settings.inflation,
            withdrawalRate: settings.withdrawalRate,
            currentAge: settings.currentAge,
            targetAge: settings.retirementAge,
            superBalance: settings.includeSuper ? superBalance : 0,
            annualSuperContribution: settings.includeSuper
                ? superContribution
                : 0,
        });
    });
    const save = async () => {
        if (pending || !result) return;
        const body = JSON.stringify(settings);
        if (request.current?.body !== body)
            request.current = { body, id: crypto.randomUUID() };
        setPending(true);
        setSaveError(null);
        setSaveMessage("");
        try {
            await command({
                action: "planning.save",
                settings,
                requestId: request.current.id,
            });
            setSaveMessage("Planning assumptions saved.");
            request.current = null;
        } catch (failure) {
            setSaveError(
                failure instanceof Error
                    ? failure.message
                    : "Unable to save assumptions. Please try again.",
            );
        } finally {
            setPending(false);
        }
    };
    return (
        <div className="space-y-8">
            <Section
                title="Financial independence"
                help="Project an accessible investment portfolio in today's dollars. Your target is annual spending divided by the chosen withdrawal rate."
                actions={
                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="secondary"
                            disabled={!data || pending}
                            onClick={() => {
                                if (data) {
                                    setSettings(data.planning);
                                    setCashFlowSource("manual");
                                    setSaveMessage("Saved assumptions loaded.");
                                }
                            }}
                        >
                            Load saved assumptions
                        </Button>
                        <Button
                            variant="primary"
                            disabled={!result || pending || !data}
                            loading={pending}
                            icon={<IconDeviceFloppy className="size-4" />}
                            onClick={() => void save()}
                        >
                            Save assumptions
                        </Button>
                    </div>
                }
            >
                <fieldset
                    disabled={pending}
                    className="space-y-4 disabled:opacity-70"
                >
                    <FormGrid>
                        <SelectField
                            label="Accessible portfolio source"
                            value={portfolioSource}
                            onValueChange={(value) => setPortfolioSource(value)}
                            hint="Primary residence, vehicles and super are excluded from accessible FIRE assets."
                        >
                            <option value="manual">
                                Enter an accessible amount
                            </option>
                            <option
                                value="tracked"
                                disabled={
                                    !data ||
                                    data.summary.incomplete ||
                                    !!query.error
                                }
                            >
                                Tracked AUD investable assets
                                {data?.summary.incomplete
                                    ? " · incomplete"
                                    : ""}
                            </option>
                        </SelectField>
                        {portfolioSource === "manual" ? (
                            <PlanningNumber
                                label="Accessible portfolio (AUD)"
                                help="Include savings and investments you can use before accessing super. Exclude your home unless this scenario explicitly assumes selling it, and keep super in its separate field."
                                value={portfolio}
                                onValueChange={setPortfolio}
                                hint="Investments and available cash you can use before accessing super. Account for debt and assets you do not intend to sell."
                            />
                        ) : (
                            <div className="space-y-1.5">
                                <p className="font-medium text-sm">
                                    Tracked AUD investable assets
                                </p>
                                <p className="py-2 font-semibold tabular-nums">
                                    {money(data?.summary.investable)}
                                </p>
                                <p className="text-kumo-subtle text-sm leading-5">
                                    Assets before debt, based on recorded
                                    balances and prices. Switch to a manual
                                    amount to deduct debt or unavailable assets.
                                    {data?.summary.excludedCurrencies.length
                                        ? ` Excludes ${data.summary.excludedCurrencies.join(", ")}.`
                                        : ""}
                                </p>
                            </div>
                        )}
                        <SelectField
                            label="Income and spending source"
                            value={cashFlowSource}
                            onValueChange={(value) => {
                                if (value === "manual" && plan.data)
                                    setSettings(settings);
                                setCashFlowSource(value);
                            }}
                            hint="Your connected plan stays up to date with employment, rent, loan repayments and budget items."
                        >
                            <option value="plan">
                                Use my connected budget
                            </option>
                            <option value="manual">Enter a scenario</option>
                        </SelectField>
                        {cashFlowSource === "plan" ? (
                            <div className="space-y-3 rounded-xl border border-kumo-line bg-kumo-tint/30 p-4 text-sm">
                                <div className="flex justify-between gap-4">
                                    <span>Annual take-home income & rent</span>
                                    <span className="font-medium tabular-nums">
                                        {plan.data
                                            ? money(settings.annualIncome)
                                            : "Loading…"}
                                    </span>
                                </div>
                                <div className="flex justify-between gap-4">
                                    <span>Annual planned spending</span>
                                    <span className="font-medium tabular-nums">
                                        {plan.data
                                            ? money(settings.annualExpenses)
                                            : "Loading…"}
                                    </span>
                                </div>
                                <TextLink href="/budget">
                                    Review my budget
                                </TextLink>
                                <p className="text-kumo-subtle leading-5">
                                    Annualised from your current monthly plan.
                                    Add everyday spending, property costs and
                                    tax allowances in Budget. Future pay changes
                                    and loan payoffs are not forecast
                                    automatically.
                                </p>
                            </div>
                        ) : (
                            <>
                                <PlanningNumber
                                    label="Annual take-home income (AUD)"
                                    value={settings.annualIncome}
                                    onValueChange={(value) =>
                                        update("annualIncome", value)
                                    }
                                    hint="After tax, HELP and any super contributions."
                                />
                                <PlanningNumber
                                    label="Annual spending (AUD)"
                                    value={settings.annualExpenses}
                                    onValueChange={(value) =>
                                        update("annualExpenses", value)
                                    }
                                    hint="All spending, including debt repayments. The remaining income is invested."
                                />
                            </>
                        )}
                        <PlanningNumber
                            label="Current age"
                            min="18"
                            max="100"
                            step="1"
                            value={settings.currentAge}
                            onValueChange={(value) =>
                                update("currentAge", value)
                            }
                        />
                        <PlanningNumber
                            label="Target age"
                            min={settings.currentAge}
                            max="100"
                            step="1"
                            value={settings.retirementAge}
                            onValueChange={(value) =>
                                update("retirementAge", value)
                            }
                        />
                        <PlanningNumber
                            label="Expected nominal return (%/year)"
                            help="Nominal return is the growth assumption before adjusting for inflation. This model then accounts for your inflation assumption. Enter a return after investment fees and taxes."
                            min="-20"
                            max="30"
                            value={settings.expectedReturn}
                            onValueChange={(value) =>
                                update("expectedReturn", value)
                            }
                            hint="After investment fees and taxes; an assumption, not a forecast."
                        />
                        <PlanningNumber
                            label="Inflation (%/year)"
                            max="20"
                            value={settings.inflation}
                            onValueChange={(value) =>
                                update("inflation", value)
                            }
                        />
                        <PlanningNumber
                            label="Withdrawal rate (%/year)"
                            help="The target portfolio is based on annual spending divided by this rate. For example, 4% implies a target of 25 times yearly spending. This is a scenario assumption, not a guarantee."
                            min="0.1"
                            max="20"
                            value={settings.withdrawalRate}
                            onValueChange={(value) =>
                                update("withdrawalRate", value)
                            }
                            hint="Used to size the target. It does not guarantee sustainable withdrawals."
                        />
                    </FormGrid>
                    <PlanningCheck
                        label="Show super separately in the projection"
                        checked={settings.includeSuper}
                        onChange={(value) => update("includeSuper", value)}
                    />
                    {settings.includeSuper && (
                        <FormGrid>
                            <PlanningNumber
                                label="Current super balance (AUD)"
                                value={superBalance}
                                onValueChange={setSuperBalance}
                            />
                            <PlanningNumber
                                label="Annual net super contribution (AUD)"
                                value={superContribution}
                                onValueChange={setSuperContribution}
                                hint="After contributions tax. This amount is separate from the accessible portfolio saving."
                            />
                        </FormGrid>
                    )}
                </fieldset>
                <Notice>
                    Real growth is (1 + nominal return) ÷ (1 + inflation) − 1.
                    Annual saving stays constant in today's dollars and is
                    invested at year-end. Super is never counted toward
                    accessible FIRE; access conditions and preservation ages are
                    not inferred. This model accumulates savings to the target
                    and does not simulate retirement withdrawals or market
                    volatility.
                </Notice>
                {!data && (
                    <p role="status" className="text-kumo-subtle text-sm">
                        {query.error
                            ? `${query.error.message} Manual scenarios are still available.`
                            : "Loading saved assumptions and portfolio options…"}
                    </p>
                )}
                {saveMessage && (
                    <p
                        role="status"
                        className="text-emerald-700 text-sm dark:text-emerald-400"
                    >
                        {saveMessage}
                    </p>
                )}
                <PlanningError message={saveError ?? error} />
            </Section>
            {result && (
                <>
                    <Metrics
                        items={[
                            {
                                label: "Accessible FIRE target",
                                value: money(result.targetPortfolio),
                            },
                            {
                                label: "Projected FIRE age",
                                value:
                                    settings.annualExpenses === 0
                                        ? "Enter spending"
                                        : result.yearsToFire === null
                                          ? "Not reached"
                                          : settings.currentAge +
                                            result.yearsToFire,
                                detail: "Accessible assets only · within 100 years",
                            },
                            {
                                label: "Annual saving",
                                value: money(
                                    settings.annualIncome -
                                        settings.annualExpenses,
                                ),
                            },
                            {
                                label: "Real return",
                                value: percent(result.realReturn * 100),
                            },
                        ]}
                    />
                    {result.depletedAfterYears !== null && (
                        <Notice>
                            Accessible assets are depleted after{" "}
                            {result.depletedAfterYears} years under this
                            spending scenario. Later values stop at zero;
                            borrowing to fund the shortfall is not modelled.
                        </Notice>
                    )}
                    {settings.annualExpenses > 0 &&
                        result.yearsToFire === null && (
                            <Notice>
                                The accessible portfolio does not reach the
                                target within 100 years under these assumptions.
                            </Notice>
                        )}
                    <PlanningChart
                        xLabel="Age"
                        label="Accessible portfolio by age"
                        secondaryLabel={
                            settings.includeSuper
                                ? "Super · separate"
                                : undefined
                        }
                        target={result.targetPortfolio}
                        points={result.trajectory
                            .filter(
                                (year) =>
                                    year.age <=
                                    Math.max(
                                        settings.retirementAge,
                                        Math.min(
                                            100,
                                            result.yearsToFire === null
                                                ? settings.retirementAge
                                                : settings.currentAge +
                                                      result.yearsToFire +
                                                      5,
                                        ),
                                    ),
                            )
                            .map((year) => ({
                                x: year.age,
                                value: year.accessible,
                                secondary: settings.includeSuper
                                    ? year.super
                                    : undefined,
                            }))}
                    />
                    <Section
                        title={`At age ${settings.retirementAge}`}
                        help={`Accessible portfolio ${money(result.atTargetAge.accessible)}${settings.includeSuper ? `; super shown separately ${money(result.atTargetAge.super)}` : ""}. All values are in today's dollars.`}
                    >
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Age</TableHead>
                                    <TableHead className="text-right">
                                        Accessible portfolio
                                    </TableHead>
                                    {settings.includeSuper && (
                                        <TableHead className="text-right">
                                            Super · separate
                                        </TableHead>
                                    )}
                                    <TableHead className="text-right">
                                        Target covered
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {result.trajectory
                                    .filter(
                                        (year) =>
                                            year.age <= 120 &&
                                            (year.year % 5 === 0 ||
                                                year.age ===
                                                    settings.retirementAge ||
                                                year.year ===
                                                    result.yearsToFire),
                                    )
                                    .map((year) => (
                                        <TableRow key={year.year}>
                                            <TableCell>
                                                {year.age}
                                                {year.age ===
                                                settings.retirementAge
                                                    ? " · target age"
                                                    : ""}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">
                                                {money(year.accessible)}
                                            </TableCell>
                                            {settings.includeSuper && (
                                                <TableCell className="text-right tabular-nums">
                                                    {money(year.super)}
                                                </TableCell>
                                            )}
                                            <TableCell className="text-right tabular-nums">
                                                {result.targetPortfolio > 0
                                                    ? percent(
                                                          (year.accessible /
                                                              result.targetPortfolio) *
                                                              100,
                                                      )
                                                    : "Enter spending"}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                            </TableBody>
                        </Table>
                    </Section>
                    <p className="text-kumo-subtle text-sm">
                        Saving stores income, spending, ages and percentage
                        assumptions only. Manual portfolio and super amounts
                        remain a local scenario.
                    </p>
                </>
            )}
        </div>
    );
}
