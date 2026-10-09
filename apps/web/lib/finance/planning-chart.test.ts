import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PlanningChart } from "../../app/components/wealth/planning-common";

// Chart rendering is independent of the field component's dialog/UI dependencies.
vi.mock("../../app/components/wealth/form", () => ({ Field: () => null }));

it("server-renders the complete chart title without React's array-children warning", () => {
    const errors = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
    try {
        const html = renderToStaticMarkup(
            createElement(PlanningChart, {
                label: "Accessible portfolio by age",
                points: [
                    { x: 30, value: 0 },
                    { x: 60, value: 1000 },
                ],
            }),
        );
        expect(errors).not.toHaveBeenCalled();
        expect(html).toMatch(
            /<title[^>]*>Accessible portfolio by age; 2 projected points from 30 to 60\. Detailed values are in the projection table\.<\/title>/,
        );
    } finally {
        errors.mockRestore();
    }
});
