import { Workspace } from "../shared/workspace";
import { RulesProvider } from "./rules-provider";
import { RulesTabs } from "./rules-tabs";

export function RulesPage() {
    return (
        <RulesProvider>
            <Workspace refined title="Transaction rules">
                <RulesTabs />
            </Workspace>
        </RulesProvider>
    );
}
