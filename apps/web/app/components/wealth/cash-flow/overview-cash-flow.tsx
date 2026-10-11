import { Section, SectionContent } from "../shared/section";
import { OverviewFlowContent } from "./overview-content";
import { OverviewFlowProvider } from "./overview-provider";
import { FlowPeriodSelect } from "./period-select";
import { CashFlowHeader } from "./section-header";

export function OverviewCashFlow() {
    return (
        <OverviewFlowProvider>
            <Section>
                <CashFlowHeader
                    title="Where your money goes"
                    actions={<FlowPeriodSelect />}
                />
                <SectionContent>
                    <OverviewFlowContent />
                </SectionContent>
            </Section>
        </OverviewFlowProvider>
    );
}
