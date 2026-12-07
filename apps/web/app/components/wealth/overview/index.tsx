import type { JSX } from "react";
import { Workspace } from "../shared/workspace";
import { OverviewContent } from "./overview-content";
import { OverviewProvider } from "./overview-provider";

/**
 * The server-rendered shell for the overview dashboard.
 *
 * The shell stays on the server; the provider and content beneath it are
 * client components that share one saved-wealth query with the refresh action.
 */
export const OverviewPage = (): JSX.Element => (
    <OverviewProvider>
        <Workspace refined className="2xl:p-0!">
            <OverviewContent />
        </Workspace>
    </OverviewProvider>
);
