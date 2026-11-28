import type { ReactElement } from "react";
// The budget breakdown loads this ring through its existing next/dynamic boundary.
// react-doctor-disable-next-line prefer-dynamic-import
import { Cell, Pie, PieChart } from "recharts";

export interface BreakdownRow {
    id: string;
    name: string;
    amount: number;
}

/** Draws the budget allocation ring in the same order and colours as its accessible legend. */
const BudgetBreakdownRing = ({
    rows,
    colours,
}: {
    rows: BreakdownRow[];
    colours: readonly string[];
}): ReactElement => (
    <PieChart width={176} height={176} accessibilityLayer={false}>
        <Pie
            data={rows}
            dataKey="amount"
            nameKey="name"
            innerRadius={61}
            outerRadius={82}
            paddingAngle={rows.length > 1 ? 2 : 0}
            stroke="none"
            isAnimationActive={false}
        >
            {rows.map((row, i) => (
                <Cell key={row.id} fill={colours[i % colours.length]} />
            ))}
        </Pie>
    </PieChart>
);

export default BudgetBreakdownRing;
