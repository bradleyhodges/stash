import type { PdfWidgetAnnoOption } from "@embedpdf/models";
import { useId, useState } from "react";

interface ChoiceRow {
    id: string;
    option: PdfWidgetAnnoOption;
}
interface ChoiceRows {
    sourceKey: string;
    rows: ChoiceRow[];
    nextId: number;
}

/** Reuses row identities across immutable SDK updates, including deletion and reorder. */
export function reconcileChoiceRows(
    previous: ChoiceRows,
    options: PdfWidgetAnnoOption[],
    sourceKey: string,
    prefix: string,
): ChoiceRows {
    const pools = new Map<string, ChoiceRow[]>();
    for (const row of previous.rows) {
        const key = JSON.stringify(row.option);
        const pool = pools.get(key) ?? [];
        pool.push(row);
        pools.set(key, pool);
    }
    const matched = options.map((option) =>
        pools.get(JSON.stringify(option))?.shift(),
    );
    const retained = new Set(
        matched
            .filter((row): row is ChoiceRow => Boolean(row))
            .map((row) => row.id),
    );
    const unused = previous.rows.filter((row) => !retained.has(row.id));
    let nextId = previous.nextId;
    const rows = options.map((option, index) => ({
        id: matched[index]?.id ?? unused.shift()?.id ?? `${prefix}-${nextId++}`,
        option,
    }));

    return { sourceKey, rows, nextId };
}

export function useChoiceOptionRows(
    widgetId: string,
    options: PdfWidgetAnnoOption[],
) {
    const prefix = useId();
    const sourceKey = `${widgetId}:${JSON.stringify(options)}`;
    const [state, setState] = useState<ChoiceRows>(() =>
        reconcileChoiceRows(
            { sourceKey, rows: [], nextId: 0 },
            options,
            sourceKey,
            prefix,
        ),
    );
    if (state.sourceKey !== sourceKey) {
        const next = reconcileChoiceRows(state, options, sourceKey, prefix);
        setState(next);

        return next.rows;
    }

    return state.rows;
}
