import type { PlanSource } from "@repo/database/budget/types";
import {
    IconCreditCard,
    IconHome,
    IconTie,
    IconWallet,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
export const planSources: Record<
    PlanSource,
    { label: string; icon: ReactNode }
> = {
    employment: {
        label: "Employment",
        icon: <IconTie />,
    },
    rental: {
        label: "Rental income",
        icon: <IconHome />,
    },
    liability: {
        label: "Loan repayments",
        icon: <IconCreditCard />,
    },
    budget: {
        label: "Other income & spending",
        icon: <IconWallet />,
    },
};
