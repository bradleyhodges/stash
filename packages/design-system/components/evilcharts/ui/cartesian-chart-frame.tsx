import type { ReactNode, RefObject } from "react";

/** Shared chart surface; overlay children remain outside the ECharts-owned DOM. */
export function CartesianChartFrame({
    containerRef,
    mountRef,
    chartId,
    css,
    className,
    children,
}: {
    containerRef: RefObject<HTMLDivElement | null>;
    mountRef: RefObject<HTMLDivElement | null>;
    chartId: string;
    css: string;
    className?: string;
    children: ReactNode;
}) {
    return (
        <div
            ref={containerRef}
            data-chart={chartId}
            className={`relative flex flex-col text-xs ${className ?? ""}`}
        >
            <style dangerouslySetInnerHTML={{ __html: css }} />
            <div className="relative min-h-0 w-full flex-1">
                <div ref={mountRef} className="h-full min-h-0 w-full" />
            </div>
            {children}
        </div>
    );
}
