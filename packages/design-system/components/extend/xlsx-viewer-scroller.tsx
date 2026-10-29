import type { XlsxScrollerRenderProps } from "@extend-ai/react-xlsx";

import { DocumentScrollArea } from "./document-scroll-area";

export function renderXlsxScroller({
    children,
    viewportProps,
}: XlsxScrollerRenderProps) {
    return (
        <DocumentScrollArea
            className="h-full min-h-0 w-full min-w-0 flex-1"
            viewportProps={viewportProps}
        >
            {children}
        </DocumentScrollArea>
    );
}
