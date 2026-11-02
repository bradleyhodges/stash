import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { PlanningChart } from "../../app/components/wealth/planning/chart";

it.each(["AUD", "NZD", "USD"])(
    "server-renders an accessible %s chart description before the interactive chart loads",
    (currency) => {
        const errors = vi
            .spyOn(console, "error")
            .mockImplementation(() => undefined);
        try {
            const html = renderToStaticMarkup(
                createElement(PlanningChart, {
                    label: "Accessible portfolio by age",
                    currency,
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
            expect(html).toContain(`· ${currency}`);
        } finally {
            errors.mockRestore();
        }
    },
);
