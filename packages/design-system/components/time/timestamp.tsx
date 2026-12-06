"use client";

import { cn } from "cnfast";
import { type ComponentProps, type ReactNode, useMemo } from "react";

import type { ConversionContext } from "../../lib/time/conversion";
import {
    defaultPresetFor,
    formatTimestamp,
    type TimestampPreset,
} from "../../lib/time/format";
import {
    parseTemporal,
    type TemporalInput,
    toIsoString,
} from "../../lib/time/parse";
import { isValidTimeZone, zoneAbbreviation } from "../../lib/time/zone";
import { ConversionTooltip } from "./conversion-table";
import { useDisplayFormats } from "./display-format-provider";
import { useTimeZone } from "./timezone-provider";

/**
 * Presets whose output always includes a time of day, and which therefore read
 * ambiguously without a zone attached.
 */
const PRESETS_WITH_TIME = new Set<TimestampPreset>([
    "time",
    "timeSeconds",
    "dateTime",
    "dateTimeSeconds",
    "full",
]);

export type TimestampProps = {
    children?: ReactNode;
    value: TemporalInput;
    /**
     * A Day.js-style token pattern such as `"D MMMM YYYY"`, or explicit `Intl`
     * options. Takes precedence over `preset`, and affects only the inline text —
     * the conversion tooltip keeps its own layout.
     */
    format?: string | Intl.DateTimeFormatOptions;
    /** Defaults to a date for calendar values and a date and time for everything else. */
    preset?: TimestampPreset;
    /**
     * Whether the value names a calendar day rather than a moment, and so should be
     * read back as written instead of converted. Inferred from the value, but worth
     * setting for a field that is a date in spirit yet arrives carrying an offset.
     */
    plain?: boolean;
    /** Pin the reading to a zone instead of following the reader. */
    zone?: string;
    /** Append the zone abbreviation. Defaults to on whenever a time is shown. */
    showZone?: boolean;
    /** Set to false to suppress the conversion tooltip. */
    tooltip?: boolean;
    /** Rendered in place of a value that cannot be understood. */
    fallback?: ReactNode;
} & Omit<ComponentProps<"time">, "children" | "dateTime">;

/**
 * Renders an instant in the reader's own timezone, with a tooltip explaining the
 * conversion whenever the same instant reads differently somewhere they care about.
 *
 * Timestamps arriving without an offset are taken to have been recorded in the
 * canonical zone, which is where this business writes its data from. A date with
 * no time of day at all is treated as a calendar fact rather than a moment, so it
 * is never shifted into another zone: a birthday falls on the same day in Sydney,
 * Austin and Auckland.
 */
export const Timestamp = ({
    children,
    value,
    format,
    preset,
    plain,
    zone,
    showZone,
    tooltip = true,
    fallback = null,
    className,
    ...props
}: TimestampProps) => {
    const { viewerZone, accountZone, canonicalZone, locale } = useTimeZone();
    const display = useDisplayFormats();
    const parsed = useMemo(() => parseTemporal(value), [value]);

    if (!parsed) {
        return <>{fallback}</>;
    }

    const isCalendarDate = plain ?? parsed.kind === "date";
    const kind = isCalendarDate ? "date" : parsed.kind;

    const defaultZone = isCalendarDate
        ? canonicalZone
        : (accountZone ?? viewerZone);
    const displayZone = isValidTimeZone(zone) ? zone : defaultZone;

    const resolvedPreset = preset ?? defaultPresetFor(kind);

    const abbreviation =
        (showZone ?? (!format && PRESETS_WITH_TIME.has(resolvedPreset)))
            ? zoneAbbreviation(displayZone, parsed.epochMs, locale)
            : null;

    const element = (
        <time
            {...props}
            // A calendar day is machine-readable as a plain date; an instant is not.
            dateTime={
                isCalendarDate
                    ? formatTimestamp(parsed.epochMs, {
                          target: { zone: displayZone },
                          format: "YYYY-MM-DD",
                      })
                    : toIsoString(parsed.epochMs)
            }
            className={cn(className)}
        >
            {children ? (
                children
            ) : (
                <>
                    {formatTimestamp(parsed.epochMs, {
                        target: { zone: displayZone },
                        format,
                        preset: resolvedPreset,
                        locale,
                        hasTime: !isCalendarDate,
                        display,
                    })}
                    {abbreviation ? (
                        <>
                            {" "}
                            <span data-slot="zone">{abbreviation}</span>
                        </>
                    ) : null}
                </>
            )}
        </time>
    );

    if (!tooltip) {
        return element;
    }

    const context: ConversionContext = {
        epochMs: parsed.epochMs,
        kind,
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
