import { BudgetDialog } from "@/app/components/wealth/budget/dialog";
import BudgetPage from "../page";

export { metadata } from "../page";

export default function Page() {
    return (
        <>
            <BudgetPage />
            <BudgetDialog />
        </>
    );
}
