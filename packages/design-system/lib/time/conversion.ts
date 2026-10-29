import {
    formatTimestamp,
    type TimestampDisplayFormats,
    type ZoneTarget,
} from "./format";
import type { TemporalKind } from "./parse";
import {
    CANONICAL_ZONE,
    DEFAULT_LOCALE,
    offsetLabel,
    offsetMinutesAt,
    UTC_ZONE,
    zoneAbbreviation,
} from "./zone";

export type ConversionRole =
    | "viewer"
    | "account"
    | "source"
    | "canonical"
    | "utc";

export interface ConversionContext {
    epochMs: number;
    kind: TemporalKind;
    sourceOffsetMinutes: number | null;
    viewerZone: string;
    accountZone: string | null;
    canonicalZone?: string;
}

export interface ConversionTarget {
    role: ConversionRole;
    target: ZoneTarget;
    /** Why this row is here, when that is worth saying. */
    qualifier: string | null;
    offsetMinutes: number;
}

export interface ConversionRow {
    role: ConversionRole;
    abbreviation: string;
    qualifier: string | null;
    /** Omitted for values that carry no time of day. */
    time: string | null;
    date: string;
}

/**
 * The distinct ways a single instant can be read, in the order they should appear.
 *
 * Deliberately cheap: this resolves offsets but formats nothing, so the decision
 * about whether a tooltip is worth offering can be made during a normal render
 * without paying for the tooltip's contents.
 *
 * Rows that land on the same offset collapse into one, since repeating an
 * identical wall clock teaches the reader nothing. The reader's own rows are
 * exempt, because seeing that a device and an account agree is itself the answer
 * to the question the tooltip gets opened to settle.
 */
export const conversionTargets = ({
    epochMs,
    kind,
    sourceOffsetMinutes,
    viewerZone,
    accountZone,
    canonicalZone = CANONICAL_ZONE,
}: ConversionContext): ConversionTarget[] => {
    // A date with no time and no offset names a calendar day rather than a moment.
    // It reads the same everywhere, so there is nothing to convert or explain.
    if (kind === "date") {
        return [
            {
                role: "canonical",
                target: { zone: canonicalZone },
                qualifier: null,
                offsetMinutes: offsetMinutesAt(canonicalZone, epochMs),
            },
        ];
    }

    const targets: ConversionTarget[] = [];
    const seen = new Set<number>();

    const add = (
        role: ConversionRole,
        target: ZoneTarget,
        qualifier: string | null,
        personal = false,
    ) => {
        const offsetMinutes =
            "zone" in target
                ? offsetMinutesAt(target.zone, epochMs)
                : target.offsetMinutes;

        if (!personal && seen.has(offsetMinutes)) {
            return;
        }

        seen.add(offsetMinutes);
        targets.push({ role, target, qualifier, offsetMinutes });
    };

    add("viewer", { zone: viewerZone }, "Your computer", true);

    if (accountZone) {
        add("account", { zone: accountZone }, "Your account", true);
    }

    if (sourceOffsetMinutes === null) {
        // No offset was given, so the canonical zone is where this was recorded.
        add("canonical", { zone: canonicalZone }, "As recorded");
    } else {
        add("source", { offsetMinutes: sourceOffsetMinutes }, "As recorded");
        add("canonical", { zone: canonicalZone }, null);
    }

    add("utc", { zone: UTC_ZONE }, null);

    return targets;
};

/** Whether this instant reads differently anywhere the reader might care about. */
export const shouldOfferConversion = (context: ConversionContext): boolean =>
    conversionTargets(context).length > 1;

export const conversionRows = (
    context: ConversionContext,
    locale: string = DEFAULT_LOCALE,
    display?: TimestampDisplayFormats,
): ConversionRow[] =>
    conversionTargets(context).map((entry) => ({
        role: entry.role,
        qualifier: entry.qualifier,
        abbreviation:
            "zone" in entry.target
                ? zoneAbbreviation(entry.target.zone, context.epochMs, locale)
                : offsetLabel(entry.offsetMinutes),
        time:
            context.kind === "date"
                ? null
                : formatTimestamp(context.epochMs, {
                      target: entry.target,
                      preset: "timeSeconds",
                      locale,
                      display,
                  }),
        date: formatTimestamp(context.epochMs, {
            target: entry.target,
            preset: display ? "date" : "dateShort",
            locale,
            display,
        }),
    }));
