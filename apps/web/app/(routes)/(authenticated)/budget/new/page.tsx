import { BudgetPage } from "@/app/components/wealth/budget/budget-page";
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
