import { boundedInteger, boundedNumber, roundMoney } from "./validation";

export interface LoanScenario {
    principal: number;
    /** Annual nominal percentage, converted to rate / 12. */
    annualRate: number;
    monthlyPayment: number;
    /** Charged before each payment; the payment includes this fee. */
    monthlyFee?: number;
    maxMonths?: number;
}
export interface LoanMonth {
    month: number;
    openingBalance: number;
    interest: number;
    fees: number;
    payment: number;
    principal: number;
    closingBalance: number;
}
export interface LoanProjection {
    status: "paid-off" | "non-amortising" | "horizon";
    months: number | null;
    remainingBalance: number;
    totalInterest: number;
    totalFees: number;
    totalPaid: number;
    schedule: LoanMonth[];
}

/** Monthly, fixed-rate end-of-period repayment model; interest rounds to cents each month. */
export function projectLoanPayoff(scenario: LoanScenario): LoanProjection {
    const {
        principal,
        annualRate,
        monthlyPayment,
        monthlyFee = 0,
        maxMonths = 600,
    } = scenario;
    boundedNumber(principal, "Loan balance");
    boundedNumber(annualRate, "Annual interest rate", 0, 100);
    boundedNumber(monthlyPayment, "Monthly payment");
    boundedNumber(monthlyFee, "Monthly fee");
    boundedInteger(maxMonths, "Projection months", 1, 1200);
    const fee = roundMoney(monthlyFee);
    let balance = roundMoney(principal);
    const schedule: LoanMonth[] = [];
    let totalInterest = 0;
    let totalFees = 0;
    let totalPaid = 0;
    let status: LoanProjection["status"] =
        balance === 0 ? "paid-off" : "horizon";
    for (let month = 1; balance > 0 && month <= maxMonths; month++) {
        const interest = roundMoney((balance * annualRate) / 1200);
        const payment = Math.min(
            roundMoney(monthlyPayment),
            roundMoney(balance + interest + fee),
        );
        const reduction = roundMoney(payment - interest - fee);
        const closingBalance = roundMoney(balance - reduction);
        schedule.push({
            month,
            openingBalance: balance,
            interest,
            fees: fee,
            payment,
            principal: reduction,
            closingBalance,
        });
        totalInterest += interest;
        totalFees += fee;
        totalPaid += payment;
        balance = closingBalance;
        if (balance === 0) {
            status = "paid-off";
            break;
        }
        if (reduction <= 0) {
            status = "non-amortising";
            break;
        }
    }
    return {
        status,
        months: status === "paid-off" ? schedule.length : null,
        remainingBalance: balance,
        totalInterest: roundMoney(totalInterest),
        totalFees: roundMoney(totalFees),
        totalPaid: roundMoney(totalPaid),
        schedule,
    };
}
