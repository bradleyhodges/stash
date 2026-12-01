"use client";

import { cn } from "cnfast";
import { type ComponentProps, type ReactNode, useMemo } from "react";

import type { ConversionContext } from "../../lib/time/conversion";
import { describeElapsed } from "../../lib/time/elapsed";
import {
    civilPartsAt,
    formatTimestamp,
    type TimestampDisplayFormats,
} from "../../lib/time/format";
import {
    parseTemporal,
    type TemporalInput,
    toIsoString,
} from "../../lib/time/parse";
import {
    anchorToZone,
    type CivilDateTime,
    civilDayNumber,
} from "../../lib/time/zone";
import { ConversionTooltip } from "./conversion-table";
import { useDisplayFormats } from "./display-format-provider";
import { useTimeZone } from "./timezone-provider";
import { type TickingLabel, useTickingLabel } from "./use-ticking-label";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** Past this age a relative label stops being useful and an absolute one is pinned. */
const ABSOLUTE_AFTER = 1.5 * HOUR;

/**
 * How finely to measure the gap.
 *
 * `fine` counts seconds and then minutes before pinning an absolute reading, which
 * suits things that just happened. `coarse` rounds to the largest unit that still
 * says something and keeps counting indefinitely, which suits dates years apart.
 */
export type RelativePrecision = "fine" | "coarse";

type Label = TickingLabel & {
    text: string;
    prefix: string;
    suffix: string;
    tabular: boolean;
};

/** Schedules the label against the next midnight in the display zone. */
const msUntilEndOfDay = (civil: CivilDateTime, zone: string, now: number) => {
    const midnight = anchorToZone(
        {
            ...civil,
            day: civil.day + 1,
            hour: 0,
            minute: 0,
            second: 0,
            millisecond: 0,
        },
        zone,
    );

    return Math.max(1, midnight - now);
};

const describeCoarse = (
    epochMs: number,
    now: number,
    locale: string,
): Label => {
    const elapsed = describeElapsed(epochMs, now, locale);

    return {
        text: "",
        prefix: elapsed.text,
        suffix: "",
        tabular: false,
        ttl: elapsed.ttl,
    };
};

const describeFine = (
    epochMs: number,
    now: number,
    zone: string,
    locale: string,
    display?: TimestampDisplayFormats,
): Label => {
    // Clock skew between a server-rendered timestamp and the browser can put the
    // timestamp in the future, which would otherwise count upwards forever.
    const elapsed = Math.max(0, now - epochMs);

    if (elapsed >= ABSOLUTE_AFTER) {
        const target = { zone };
        const reference = civilPartsAt(target, now);
        const sameDay =
            civilDayNumber(civilPartsAt(target, epochMs)) ===
            civilDayNumber(reference);

        if (sameDay) {
            return {
                text: formatTimestamp(epochMs, {
                    target,
                    preset: "time",
                    locale,
                    display,
                }),
                prefix: "Today, at ",
                suffix: "",
                tabular: true,
                // "Today" stops being true at midnight, so this label has to
                // outlive the day rather than settling for good.
                ttl: msUntilEndOfDay(reference, zone, now),
            };
        }

        return {
            text: formatTimestamp(epochMs, {
                target,
                preset: "dateTime",
                locale,
                display,
            }),
            prefix: "",
            suffix: "",
            tabular: false,
            ttl: null,
        };
    }

    if (elapsed < 5 * SECOND) {
        return {
            text: "",
            prefix: "A few seconds ago",
            suffix: "",
            tabular: false,
            ttl: 5 * SECOND - elapsed,
        };
    }

    if (elapsed < 45 * SECOND) {
        return {
            text: `${Math.floor(elapsed / SECOND)}`,
            prefix: "",
            suffix: " seconds ago",
            tabular: true,
            ttl: SECOND - (elapsed % SECOND),
        };
    }

    if (elapsed < 90 * SECOND) {
        return {
            text: "",
            prefix: "A minute ago",
            suffix: "",
            tabular: false,
            ttl: 90 * SECOND - elapsed,
        };
    }

    const minutes = Math.round(elapsed / MINUTE);

    return {
        text: `${minutes}`,
        prefix: "",
        suffix: " minutes ago",
        tabular: true,
        ttl: Math.min(
            // A rounded minute count flips over on the half minute.
            (minutes + 0.5) * MINUTE - elapsed,
            ABSOLUTE_AFTER - elapsed,
        ),
    };
};

export type RelativeTimestampProps = {
    value: TemporalInput;
    precision?: RelativePrecision;
    /** Set to false to suppress the conversion tooltip. */
    tooltip?: boolean;
    /** Rendered in place of a value that cannot be understood. */
    fallback?: ReactNode;
} & Omit<ComponentProps<"time">, "children" | "dateTime">;

/**
 * Describes how long ago something happened, falling back to an absolute reading
 * in the reader's own timezone once "ago" stops being informative.
 */
export const RelativeTimestamp = ({
    value,
    precision = "fine",
    tooltip = true,
    fallback = null,
    className,
    ...props
}: RelativeTimestampProps) => {
    const { viewerZone, accountZone, canonicalZone, locale } = useTimeZone();
    const display = useDisplayFormats();
    const parsed = useMemo(() => parseTemporal(value), [value]);

    // A date with no time of day names a calendar day, not a moment, so it is read
    // back in the zone it was anchored to rather than shifted into the reader's.
    const displayZone =
        parsed?.kind === "date" ? canonicalZone : (accountZone ?? viewerZone);

    const epochMs = parsed?.epochMs ?? null;

    const label = useTickingLabel<Label>((now) => {
        if (epochMs === null) {
            return null;
        }

        return precision === "coarse"
            ? describeCoarse(epochMs, now, locale)
            : describeFine(epochMs, now, displayZone, locale, display);
    }, `${epochMs}|${displayZone}|${locale}|${precision}|${display?.dateFormat}|${display?.timeFormat}`);

    if (!parsed) {
        return <>{fallback}</>;
    }

    const element = (
        <time
            {...props}
            dateTime={toIsoString(parsed.epochMs)}
            className={cn(className)}
        >
            {label?.prefix ? (
                <span data-slot="prefix">{label.prefix}</span>
            ) : null}
            {label?.text ? (
                <span
                    data-slot="number"
                    className={cn(label.tabular && "tabular-nums")}
                >
                    {label.text}
                </span>
            ) : null}
            {label?.suffix ? (
                <span data-slot="suffix">{label.suffix}</span>
            ) : null}
        </time>
    );

    if (!tooltip) {
        return element;
    }

    const context: ConversionContext = {
        epochMs: parsed.epochMs,
        kind: parsed.kind,
        sourceOffsetMinutes: parsed.sourceOffsetMinutes,
        viewerZone,
        accountZone,
        canonicalZone,
    };

    return (
        <ConversionTooltip context={context} locale={locale}>
            {element}
        </ConversionTooltip>
    );
};
