"use client";

import { Button } from "@repo/design-system/components/button";
import type { JSX } from "react";
import { useEffect, useRef, useState } from "react";
import type {
    TaxPlanningEstimate,
    TaxPlanningInput,
} from "@/lib/finance/tax-planning";
import {
    type FamilyBenefitReport,
    taxReportCsv,
    taxReportRows,
    taxReportText,
} from "@/lib/finance/tax-report";

/** The report stays in the browser until its owner chooses to copy, save or print it. */
export const TaxReportActions = ({
    input,
    estimate,
    family,
}: {
    input: TaxPlanningInput;
    estimate: TaxPlanningEstimate;
    family?: FamilyBenefitReport;
}): JSX.Element => {
    const [feedback, setFeedback] = useState("");
    const printFrame = useRef<HTMLIFrameElement | null>(null);
    const downloadUrl = useRef<string | null>(null);
    useEffect(
        () => () => {
            printFrame.current?.remove();
            if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
        },
        [],
    );
    const rows = () => taxReportRows(input, estimate, family);

    /**
     * Builds a temporary print document containing only the tax estimate and removes it when
     * printing ends.
     */
    const print = (): void => {
        printFrame.current?.remove();
        const frame = document.createElement("iframe");
        frame.title = "Tax estimate print preview";
        frame.hidden = true;
        document.body.append(frame);
        printFrame.current = frame;

        // Check that the browser created a usable frame before preparing the report
        const doc = frame.contentDocument;
        if (!doc || !frame.contentWindow) {
            frame.remove();
            setFeedback(
                "Printing is unavailable. Download or copy the estimate instead.",
            );

            return;
        }
        doc.title = `Stash tax estimate ${input.year}`;
        const content = doc.createElement("pre");
        content.style.cssText =
            "white-space:pre-wrap;overflow-wrap:anywhere;font:11pt/1.5 sans-serif;color:#111;background:#fff";
        content.textContent = taxReportText(rows());
        doc.body.append(content);
        frame.contentWindow.addEventListener(
            "afterprint",
            () => frame.remove(),
            { once: true },
        );
        try {
            frame.contentWindow.print();
        } catch {
            frame.remove();
            setFeedback(
                "Printing is unavailable. Download or copy the estimate instead.",
            );
        }
    };

    return (
        <div className="space-y-2 print:hidden">
            <div className="flex flex-wrap gap-2">
                <Button
                    variant="secondary"
                    onClick={async () => {
                        try {
                            await navigator.clipboard.writeText(
                                taxReportText(rows()),
                            );
                            setFeedback(
                                "Estimate and assumptions copied. Share only with people you trust.",
                            );
                        } catch {
                            setFeedback(
                                "Copying is unavailable. Download the estimate instead.",
                            );
                        }
                    }}
                >
                    Copy estimate
                </Button>

                <Button
                    variant="secondary"
                    onClick={() => {
                        if (downloadUrl.current)
                            URL.revokeObjectURL(downloadUrl.current);
                        // The download ref is revoked on replacement and in the unmount cleanup.
                        // react-doctor-disable-next-line no-create-object-url-without-revoke
                        const url = URL.createObjectURL(
                            new Blob(["\uFEFF", taxReportCsv(rows())], {
                                type: "text/csv;charset=utf-8",
                            }),
                        );
                        downloadUrl.current = url;
                        const link = document.createElement("a");
                        link.href = url;
                        link.download = `stash-tax-estimate-${input.year}.csv`;
                        link.click();
                        setFeedback(
                            "Download prepared with your estimate and assumptions.",
                        );
                    }}
                >
                    Download CSV
                </Button>

                <Button variant="secondary" onClick={print}>
                    Print estimate
                </Button>
            </div>

            <p className="text-sm text-kumo-subtle" role="status">
                {feedback ||
                    "Exports include the amounts and assumptions you entered."}
            </p>
        </div>
    );
};
