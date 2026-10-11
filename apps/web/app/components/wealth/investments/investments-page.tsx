import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../shared/help-callout";
import { Notice } from "../shared/notice";
import { SectionHeader, SectionTitle } from "../shared/section";
import { Workspace } from "../shared/workspace";
import { InvestmentsContent } from "./investments-content";
import { TradeDialog } from "./trade-dialog";

export function InvestmentsPage() {
    return (
        <Workspace refined title="Investments" actions={<TradeDialog />}>
            <InvestmentsContent
                headers={{
                    holdings: (
                        <SectionHeader>
                            <div className="flex items-center gap-0.5">
                                <SectionTitle>Your portfolio</SectionTitle>
                                <HelpCallout>
                                    <HelpCalloutTrigger aria-label="About your portfolio" />
                                    <HelpCalloutContent>
                                        <HelpCalloutHeader>
                                            <HelpCalloutTitle>
                                                Your portfolio
                                            </HelpCalloutTitle>
                                            <HelpCalloutClose />
                                        </HelpCalloutHeader>
                                        <HelpCalloutDescription>
                                            Price dates make older valuations
                                            visible. Trades record activity; a
                                            valuation updates the current price.
                                        </HelpCalloutDescription>
                                    </HelpCalloutContent>
                                </HelpCallout>
                            </div>
                        </SectionHeader>
                    ),
                    trades: (
                        <SectionHeader>
                            <div className="flex items-center gap-0.5">
                                <SectionTitle>Trade history</SectionTitle>
                            </div>
                        </SectionHeader>
                    ),
                    dividends: (
                        <SectionHeader>
                            <div className="flex items-center gap-0.5">
                                <SectionTitle>
                                    Dividends and distributions
                                </SectionTitle>
                                <HelpCallout>
                                    <HelpCalloutTrigger aria-label="About dividends and distributions" />
                                    <HelpCalloutContent>
                                        <HelpCalloutHeader>
                                            <HelpCalloutTitle>
                                                Dividends and distributions
                                            </HelpCalloutTitle>
                                            <HelpCalloutClose />
                                        </HelpCalloutHeader>
                                        <HelpCalloutDescription>
                                            Cash received, withholding and
                                            franking credits remain separate.
                                        </HelpCalloutDescription>
                                    </HelpCalloutContent>
                                </HelpCallout>
                            </div>
                        </SectionHeader>
                    ),
                }}
                notice={
                    <Notice>
                        Prices are manually recorded, not a live market feed.
                        For dividend reinvestment, record the distribution and
                        its associated purchase as separate entries. No trades
                        are placed through Stash.
                    </Notice>
                }
            />
        </Workspace>
    );
}
