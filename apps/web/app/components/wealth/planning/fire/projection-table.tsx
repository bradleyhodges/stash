import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { JSX } from "react";
import { money, percent } from "@/lib/wealth/format";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../../shared/help-callout";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../shared/section";
import type { FireScenarioState } from "./use-scenario";

export const FireProjectionTable = ({
    state,
}: {
    state: FireScenarioState;
}): JSX.Element | null => {
    const { settings, result, currency } = state;
    if (!result) return null;

    return (
        <Section>
            <SectionHeader>
                <div className="flex items-center gap-0.5">
                    <SectionTitle>{`At age ${settings.retirementAge}`}</SectionTitle>

                    <HelpCallout>
                        <HelpCalloutTrigger
                            aria-label={`About at age ${settings.retirementAge}`}
                        />

                        <HelpCalloutContent>
                            <HelpCalloutHeader>
                                <HelpCalloutTitle>{`At age ${settings.retirementAge}`}</HelpCalloutTitle>

                                <HelpCalloutClose />
                            </HelpCalloutHeader>

                            <HelpCalloutDescription>{`Accessible portfolio ${money(result.atTargetAge.accessible, currency)}${settings.includeSuper ? `; super shown separately ${money(result.atTargetAge.super, currency)}` : ""}. All values are in today's dollars (${currency}).`}</HelpCalloutDescription>
                        </HelpCalloutContent>
                    </HelpCallout>
                </div>
            </SectionHeader>

            <SectionContent>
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
                                        year.age === settings.retirementAge ||
                                        year.year === result.yearsToFire),
                            )
                            .map((year) => (
                                <TableRow key={year.year}>
                                    <TableCell>
                                        {year.age}

                                        {year.age === settings.retirementAge
                                            ? " · target age"
                                            : ""}
                                    </TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {money(year.accessible, currency)}
                                    </TableCell>

                                    {settings.includeSuper && (
                                        <TableCell className="text-right tabular-nums">
                                            {money(year.super, currency)}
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
            </SectionContent>
        </Section>
    );
};
