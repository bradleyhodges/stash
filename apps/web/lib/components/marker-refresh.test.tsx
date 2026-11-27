import { createRequire } from "node:module";
import * as marker from "@repo/design-system/components/ui/marker";
import * as components from "@repo/design-system/components/ui/marker/marker";
import { markerVariants } from "@repo/design-system/components/ui/marker/variants";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

const { isReactRefreshBoundary } = createRequire(import.meta.url)(
    "next/dist/compiled/@next/react-refresh-utils/dist/internal/helpers",
).default as { isReactRefreshBoundary: (exports: object) => boolean };

it("recognises the Marker implementation as a Next refresh boundary and preserves the public exports", () => {
    expect(isReactRefreshBoundary(components)).toBe(true);
    expect(marker.Marker).toBe(components.Marker);
    expect(marker.MarkerContent).toBe(components.MarkerContent);
    expect(marker.MarkerIcon).toBe(components.MarkerIcon);
    expect(marker.markerVariants).toBe(markerVariants);
    expect(marker.markerVariants({ variant: "border" })).toContain("border-b");

    const markup = renderToStaticMarkup(
        <marker.Marker variant="separator">
            <marker.MarkerIcon />
            <marker.MarkerContent>Divider</marker.MarkerContent>
        </marker.Marker>,
    );
    expect(markup).toContain('data-variant="separator"');
    expect(markup).toContain('data-slot="marker-content"');
    expect(markup).toContain('data-slot="marker-icon"');
});
