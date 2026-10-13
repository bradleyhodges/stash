import { Notice } from "../shared/notice";
import {
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "../shared/section";
import { TextLink } from "../shared/text-link";
import { Workspace } from "../shared/workspace";
import { HistoryContent } from "./history-content";

export function HistoryPage() {
    return (
        <Workspace refined title="History">
            <HistoryContent
                headers={{
                    snapshots: (
                        <SectionHeader>
                            <div>
                                <SectionTitle>Net worth history</SectionTitle>
                                <SectionDescription>
                                    Totals are saved automatically each day. A
                                    detailed snapshot is saved on the first day
                                    of every month.
                                </SectionDescription>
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
                        <p>
                            History keeps the values available when each record
                            was saved, even after an asset or liability is
                            archived.
                        </p>
                        <p>
                            For an optional monthly email report, visit{" "}
                            <TextLink href="/settings/notifications">
                                notification settings
                            </TextLink>
                            .
                        </p>
                    </Notice>
                }
            />
        </Workspace>
    );
}
