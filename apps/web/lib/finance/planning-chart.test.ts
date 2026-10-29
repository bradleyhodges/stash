import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { PlanningChart } from "../../app/components/wealth/planning/chart";

it("server-renders an accessible chart description before the interactive chart loads", () => {
    const errors = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
    try {
        const html = renderToStaticMarkup(
            createElement(PlanningChart, {
                label: "Accessible portfolio by age",
                xLabel: "Age",
                points: [
                    { x: 30, value: 0 },
                    { x: 60, value: 1000 },
                ],
            }),
        );
        expect(errors).not.toHaveBeenCalled();
        expect(html).toContain(
            'aria-label="Accessible portfolio by age. Exact values are available in the projection table."',
        );
        expect(html).toContain("Accessible portfolio by age");
    } finally {
        errors.mockRestore();
    }
});
