import type { ReactElement } from "react";
import { Loading } from "@/app/components/loading";
import { DashboardSample } from "@/app/components/wealth/overview/sample";
import { Workspace } from "@/app/components/wealth/shared/workspace";

/** Use the same dashboard layout while the route and the saved balances load. */
const DashboardLoading = (): ReactElement => (
    <Workspace refined className="2xl:p-0!">
        <Loading label="Loading dashboard">
            <DashboardSample />
        </Loading>
    </Workspace>
);

export default DashboardLoading;
