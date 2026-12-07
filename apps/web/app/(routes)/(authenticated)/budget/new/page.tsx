import { BudgetPage } from "@/app/components/wealth/budget";
import { BudgetDialog } from "@/app/components/wealth/budget/dialog";

export { metadata } from "../page";

export default function Page() {
    return (
        <>
            <BudgetPage />
            <BudgetDialog />
        </>
    );
}
