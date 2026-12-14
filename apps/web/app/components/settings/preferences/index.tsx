import type { ReactElement } from "react";
import { InfoPopover } from "../../wealth/shared/info-popover";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../wealth/shared/section";
import { TextLink } from "../../wealth/shared/text-link";
import { Workspace } from "../../wealth/shared/workspace";
import { AccountDetails } from "./account-details";
import { BudgetPreferences } from "./budget";
import { CalendarPreferences } from "./calendar";
import { LoanProjectionPreferences } from "./loan-projection";
import { PreferenceTabs } from "./tabs";
import { ThemePreference } from "./theme";
import { WeekPreference } from "./week";

/** Keeps the existing user settings together on the first tab alongside the shared category editor. */
export const PreferencesPage = (): ReactElement => (
    <Workspace refined title="Preferences">
        <PreferenceTabs>
            <div className="grid min-w-0 items-start gap-6 xl:grid-cols-2">
                <Section>
                    <SectionHeader>
                        <SectionTitle className="flex items-center gap-0.5">
                            Appearance
                            <InfoPopover title="Appearance">
                                Choose how Stash looks on this device. Your
                                theme follows this browser.
                            </InfoPopover>
                        </SectionTitle>
                    </SectionHeader>

                    <SectionContent>
                        <div className="min-w-0">
                            <ThemePreference />
                        </div>
                    </SectionContent>
                </Section>

                <Section>
                    <SectionHeader>
                        <SectionTitle className="flex items-center gap-0.5">
                            Calendar
                            <InfoPopover title="Calendar">
                                Choose the first day shown in your bills
                                calendar and the financial calendar used by your
                                quarter countdown.
                            </InfoPopover>
                        </SectionTitle>
                    </SectionHeader>

                    <SectionContent>
                        <div className="grid gap-6">
                            <WeekPreference />

                            <CalendarPreferences />
                        </div>
                    </SectionContent>
                </Section>

                <Section>
                    <SectionHeader>
                        <SectionTitle>Budget items</SectionTitle>
                    </SectionHeader>

                    <SectionContent>
                        <BudgetPreferences />
                    </SectionContent>
                </Section>

                <Section>
                    <SectionHeader>
                        <SectionTitle>Loan projections</SectionTitle>
                    </SectionHeader>

                    <SectionContent>
                        <LoanProjectionPreferences />
                    </SectionContent>
                </Section>

                <Section>
                    <SectionHeader>
                        <SectionTitle>Your account</SectionTitle>
                    </SectionHeader>

                    <SectionContent>
                        <AccountDetails />
                    </SectionContent>
                </Section>

                <Section>
                    <SectionHeader>
                        <SectionTitle className="flex items-center gap-0.5">
                            Your finances
                            <InfoPopover title="Your finances">
                                Reports total the instance reporting currency.
                                Each record keeps its own currency, and other
                                currencies are shown separately. Amounts are not
                                converted.
                            </InfoPopover>
                        </SectionTitle>
                    </SectionHeader>

                    <SectionContent>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <TextLink href="/accounts">
                                Bank connections and balances
                            </TextLink>

                            <TextLink href="/rules">Transaction rules</TextLink>

                            <TextLink href="/income">
                                Income and Stripe
                            </TextLink>

                            <TextLink href="/planning">
                                Planning assumptions
                            </TextLink>
                        </div>
                    </SectionContent>
                </Section>
            </div>
        </PreferenceTabs>
    </Workspace>
);
