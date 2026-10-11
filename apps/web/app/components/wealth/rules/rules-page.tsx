import { Notice } from "../shared/notice";
import { Workspace } from "../shared/workspace";
import { AddRule } from "./add-rule";
import { RulesContent } from "./rules-content";
import { RulesProvider } from "./rules-provider";

export function RulesPage() {
    return (
        <RulesProvider>
            <Workspace refined title="Transaction rules" actions={<AddRule />}>
                <RulesContent />
                <Notice>
                    Rules run in creation order; the first match wins. Matching
                    ignores capitalisation. A category you set directly on a
                    transaction always takes priority.
                </Notice>
            </Workspace>
        </RulesProvider>
    );
}
