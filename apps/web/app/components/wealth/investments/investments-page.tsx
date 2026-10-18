import { InfoPopover } from "../shared/info-popover";
import { Workspace } from "../shared/workspace";
import { InvestmentsContent } from "./investments-content";
import { TradeDialog } from "./trade-dialog";

export function InvestmentsPage() {
    return (
        <Workspace refined title="Investments" actions={<TradeDialog />}>
            <InvestmentsContent
                headers={{
                    holdings: (
                        <header className="flex items-center gap-1">
                            <h2 className="font-bold text-lg tracking-tight">
                                Your portfolio
                            </h2>
                            <InfoPopover title="Your portfolio">
                                Values use your recorded prices. Update a
                                holding’s price from its actions menu when you
                                have a more recent valuation.
                            </InfoPopover>
                        </header>
                    ),
                    trades: (
                        <header>
                            <h2 className="font-bold text-lg tracking-tight">
                                Trade history
                            </h2>
                            <p className="mt-1 text-kumo-subtle text-sm">
                                Your recorded purchases, sales and brokerage.
                            </p>
                        </header>
                    ),
                    dividends: (
                        <header className="flex items-center gap-1">
                            <h2 className="font-bold text-lg tracking-tight">
                                Dividends & distributions
                            </h2>
                            <InfoPopover title="Dividends and distributions">
                                Cash received, withholding and franking credits
                                are recorded separately. For reinvested
                                dividends, record the distribution and the
                                associated purchase.
                            </InfoPopover>
                        </header>
                    ),
                }}
                notice={
                    <p className="text-kumo-subtle text-xs leading-5">
                        Prices are manually recorded. Stash does not place
                        trades or provide a live market feed.
                    </p>
                }
            />
        </Workspace>
    );
}
