"use client";

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@repo/design-system/components/dialog";
import { Button } from "@repo/design-system/components/kumo/components/button";
import type { RecordDetail } from "@repo/shared/records/types";
import type { ReactElement } from "react";
import { EmployerLogo } from "../../income/employment/employer-logo";

/** Displays employer and Stripe record metadata without edit actions. */
export const RecordDetailsDialog = ({
    detail,
    onClose,
}: {
    detail: Extract<RecordDetail, { kind: "employer" | "stripe" }>;
    onClose: () => void;
}): ReactElement => {
    const name =
        detail.kind === "employer"
            ? detail.record.legalName
            : detail.record.name;

    const fields =
        detail.kind === "employer"
            ? [
                  ["ABN", detail.record.abn],
                  ["Website", detail.record.domain],
              ]
            : [
                  ["Stripe account", detail.record.remoteId],
                  ["Mode", detail.record.livemode ? "Live" : "Test"],
                  [
                      "Connection",
                      detail.record.disabledAt ? "Disconnected" : "Connected",
                  ],
              ];

    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent>
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-3">
                        {detail.kind === "employer" && (
                            <EmployerLogo
                                id={detail.record.id}
                                domain={detail.record.domain}
                            />
                        )}

                        {name}
                    </DialogTitle>

                    <DialogDescription>
                        {detail.kind === "employer"
                            ? "Employer details used by your employment records."
                            : "Connected account details from Stripe."}
                    </DialogDescription>
                </DialogHeader>

                <dl className="space-y-3">
                    {fields.map(([label, value]) => (
                        <div
                            className="flex flex-wrap justify-between gap-2"
                            key={label}
                        >
                            <dt className="text-kumo-subtle">{label}</dt>

                            <dd className="wrap-break-word">
                                {value || "Not provided"}
                            </dd>
                        </div>
                    ))}
                </dl>

                <DialogFooter>
                    <Button onClick={onClose}>Done</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
