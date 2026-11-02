import type { FC } from "react";

import type { BrushProps } from "./echarts-brush-renderer";

export type {
    BrushGeometry,
    BrushOverlayElements,
    BrushOverlayParams,
    BrushProps,
    BrushRange,
} from "./echarts-brush-renderer";
export {
    BRUSH_BORDER_OPACITY,
    buildBrushDataZoom,
    syncBrushOverlay,
} from "./echarts-brush-renderer";

/** Declares the optional zoom brush in the chart configuration. */
export const Brush: FC<BrushProps> = () => null;
