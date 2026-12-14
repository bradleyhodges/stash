import type { ReactElement } from "react";

/** Measure a responsive field without registering a control or triggering form validation. */
export const FieldSample = ({ label }: { label: string }): ReactElement => (
    <div className="min-w-0 space-y-2">
        <p className="text-sm font-medium">{label}</p>

        <div skullet-block="" className="h-9 rounded-lg" />
    </div>
);

/** Reserve a check box, its label and the explanation underneath it. */
export const ToggleSample = ({ label }: { label: string }): ReactElement => (
    <div className="flex items-start gap-3 border-b border-kumo-line py-4 last:border-0">
        <div skullet-block="" className="mt-0.5 size-4 shrink-0 rounded" />

        <div className="space-y-1 text-sm">
            <p className="font-medium">{label}</p>

            <p className="max-w-xl">
                Details about this preference and how it applies to your
                account.
            </p>
        </div>
    </div>
);

/** Match a group of settings or calculator inputs while its module or data loads. */
export const FieldsSample = ({
    labels,
}: {
    labels: string[];
}): ReactElement => (
    <div className="grid gap-4 sm:grid-cols-2">
        {labels.map((label) => (
            <FieldSample key={label} label={label} />
        ))}
    </div>
);
