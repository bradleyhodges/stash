import { Notice } from "../shared/notice";
import { SectionHeader, SectionTitle } from "../shared/section";
import { Workspace } from "../shared/workspace";
import { HistoryContent } from "./history-content";

export function HistoryPage() {
    return (
        <Workspace refined title="History">
            <HistoryContent
                headers={{
                    snapshots: (
                        <SectionHeader>
                            <div className="flex items-center gap-0.5">
                                <SectionTitle>Net worth snapshots</SectionTitle>
                            </div>
                        </SectionHeader>
                    ),
                    valuations: (
                        <SectionHeader>
                            <div className="flex items-center gap-0.5">
                                <SectionTitle>
                                    Recorded asset values
                                </SectionTitle>
                            </div>
                        </SectionHeader>
                    ),
                    liabilityPayments: (
                        <SectionHeader>
                            <div className="flex items-center gap-0.5">
                                <SectionTitle>Recorded repayments</SectionTitle>
                            </div>
                        </SectionHeader>
                    ),
                }}
                notice={
                    <Notice>
                        Historical entries remain when an asset or liability is
                        archived. A net worth snapshot captures the available
                        balances at the time it is recorded.
                    </Notice>
                }
            />
        </Workspace>
    );
}
