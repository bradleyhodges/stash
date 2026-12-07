import type { ReactElement } from "react";
import { Workspace } from "../shared/workspace";
import { PayeesContent } from "./content";
import { PayeeDialog } from "./dialog";

export const PayeesPage = (): ReactElement => {
    return (
        <Workspace
            refined
            title="Payees"
            description="Keep the people and businesses in your budget organised."
            actions={<PayeeDialog />}
        >
            <PayeesContent />
        </Workspace>
    );
};
