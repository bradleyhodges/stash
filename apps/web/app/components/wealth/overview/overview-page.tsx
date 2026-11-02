import { Workspace } from "../shared/workspace";
import { OverviewActions } from "./actions";
import { OverviewContent } from "./overview-content";
import { OverviewProvider } from "./overview-provider";

/**
 * The server-rendered shell for the overview dashboard.
 *
 * The shell stays on the server; the provider and content beneath it are
 * client components that share one saved-wealth query with the refresh action.
 */
export const OverviewPage = () => (
    <OverviewProvider>
        <Workspace
            refined
            title="Your money, in view"
            description="What you own and owe, how this month is tracking, and what’s coming up."
            actions={<OverviewActions />}
        >
            <OverviewContent />
        </Workspace>
    </OverviewProvider>
);
