import type { JSX } from "react";
import { Workspace } from "../shared/workspace";
import { RulesProvider } from "./rules-provider";
import { RulesTabs } from "./rules-tabs";

export const RulesPage = (): JSX.Element => (
    <RulesProvider>
        <Workspace refined title="Transaction rules">
            <RulesTabs />
        </Workspace>
    </RulesProvider>
);
