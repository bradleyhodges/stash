import { CartesianChartFrame } from "@repo/design-system/components/evilcharts/ui/cartesian-chart-frame";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

it("preserves chart CSS while preventing it from closing the server-rendered style element", () => {
    const css = '[data-chart="test"] { --color-series-0: red; }';
    const render = (text: string) =>
        renderToStaticMarkup(
            <CartesianChartFrame
                containerRef={createRef()}
                mountRef={createRef()}
                chartId="test"
                css={text}
            >
                <span>Legend</span>
            </CartesianChartFrame>,
        );
    const ordinary = document.createElement("div");
    ordinary.innerHTML = render(css);
    expect(ordinary.querySelector("style")?.textContent).toBe(css);
    expect(ordinary.querySelector("[data-chart=test] span")?.textContent).toBe(
        "Legend",
    );
    const hostile = document.createElement("div");
    hostile.innerHTML = render(
        `${css}</style><script>window.compromised=true</script>`,
    );
    expect(hostile.querySelector("script")).toBeNull();
    expect(hostile.querySelectorAll("style")).toHaveLength(1);
});
