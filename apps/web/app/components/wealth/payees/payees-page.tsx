import { Workspace } from "../shared/workspace";
import { PayeeDialog } from "./payee-dialog";
import { PayeesContent } from "./payees-content";

export function PayeesPage() {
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
}
