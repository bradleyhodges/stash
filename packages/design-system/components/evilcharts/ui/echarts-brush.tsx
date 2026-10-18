import type { FC } from "react";
import type { BrushProps } from "./echarts-brush-renderer";
export {
    BRUSH_BORDER_OPACITY,
    syncBrushOverlay,
    buildBrushDataZoom,
} from "./echarts-brush-renderer";
export type {
    BrushProps,
    BrushRange,
    BrushGeometry,
    BrushOverlayParams,
    BrushOverlayElements,
} from "./echarts-brush-renderer";

/** Declares the optional zoom brush in the chart configuration. */
export const Brush: FC<BrushProps> = () => null;
