import type {
    AllocationPlan,
    ResolvedAllocation,
} from "../budget/allocation-types";
import type {
    Employer,
    Employment,
    IncomeState,
    RentalIncome,
    StripeConnection,
} from "../income/types";
import type {
    Asset,
    BankAccount,
    Budget,
    Goal,
    Holding,
    Liability,
    SuperAccount,
} from "../wealth/types";

/** Only the requested record and the choices needed by its existing form cross this boundary. */
export type RecordDetail =
    | { kind: "account"; record: BankAccount }
    | {
          kind: "property" | "vehicle" | "asset";
          record: Asset;
          liabilities: Liability[];
      }
    | { kind: "liability"; record: Liability; accounts: BankAccount[] }
    | { kind: "employment"; record: Employment; state: IncomeState }
    | { kind: "rental"; record: RentalIncome; state: IncomeState }
    | { kind: "holding"; record: Holding }
    | { kind: "budget"; record: Budget }
    | { kind: "allocation"; record: ResolvedAllocation; plan: AllocationPlan }
    | { kind: "goal"; record: Goal }
    | { kind: "super"; record: SuperAccount }
    | { kind: "employer"; record: Employer }
    | { kind: "stripe"; record: StripeConnection };
