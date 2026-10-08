"use client";

import { Spinner } from "@repo/design-system/components/spinner";
import { ConversionTooltip } from "@repo/design-system/components/time/conversion-table";
import { useTimeZone } from "@repo/design-system/components/time/timezone-provider";
import {
    type TickingLabel,
    useTickingLabel,
} from "@repo/design-system/components/time/use-ticking-label";
import type { ConversionContext } from "@repo/design-system/lib/time/conversion";
import { formatTimestamp } from "@repo/design-system/lib/time/format";
import {
    parseTemporal,
    type TemporalInput,
    toIsoString,
} from "@repo/design-system/lib/time/parse";
import { cn } from "@repo/design-system/lib/utils";
import { IconInfoCircle } from "@tabler/icons-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

// Past this age a relative label stops being useful, so we pin an absolute
// timestamp and stop ticking for good.
const ABSOLUTE_AFTER = 50 * MINUTE;

const ROW_CLASS =
    "flex w-full origin-right items-start justify-start gap-2 text-left text-gray-500 text-xs leading-3.5 px-3";

const FADE = {
    initial: { opacity: 0, filter: "blur(10px)", scale: 0.95 },
    animate: { opacity: 1, filter: "blur(0px)", scale: 1 },
    exit: { opacity: 0, filter: "blur(10px)", scale: 0.95 },
    transition: { duration: 0.3 },
};

const FADE_REDUCED = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { duration: 0.15 },
};

type Label = TickingLabel & { text: string };

const describe = (
    epochMs: number,
    now: number,
    zone: string,
    locale: string,
): Label => {
    // Clock skew between the server-rendered timestamp and the browser can put the
    // timestamp in the future, which would otherwise count upwards forever.
    const elapsed = Math.max(0, now - epochMs);

    if (elapsed >= ABSOLUTE_AFTER) {
        return {
            text: `on ${formatTimestamp(epochMs, {
                target: { zone },
                preset: "dateTimeSeconds",
                locale,
            })}`,
            ttl: null,
        };
    }

    if (elapsed < 5 * SECOND) {
        return { text: "a few seconds ago", ttl: 5 * SECOND - elapsed };
    }

    if (elapsed < 45 * SECOND) {
        return {
            text: `${Math.floor(elapsed / SECOND)} seconds ago`,
            ttl: SECOND - (elapsed % SECOND),
        };
    }

    if (elapsed < 90 * SECOND) {
        return { text: "a minute ago", ttl: 90 * SECOND - elapsed };
    }

    const minutes = Math.round(elapsed / MINUTE);

    return {
        text: `${minutes} minutes ago`,
        ttl: Math.min(
            // A rounded minute count flips over on the half minute.
            (minutes + 0.5) * MINUTE - elapsed,
            ABSOLUTE_AFTER - elapsed,
        ),
    };
};

export const LastUpdated = ({
    lastUpdated,
    isUpdating,
    className,
}: {
    lastUpdated: TemporalInput;
    isUpdating: boolean;
    className?: string;
}) => {
    const reduceMotion = useReducedMotion();
    const { viewerZone, accountZone, canonicalZone, locale } = useTimeZone();

    const parsed = parseTemporal(lastUpdated);
    const epochMs = parsed?.epochMs ?? null;
    const displayZone = accountZone ?? viewerZone;

    const label = useTickingLabel<Label>(
        (now) =>
            epochMs === null
                ? null
                : describe(epochMs, now, displayZone, locale),
        `${epochMs}|${displayZone}|${locale}`,
        !isUpdating,
    );

    const fade = reduceMotion ? FADE_REDUCED : FADE;

    if (!isUpdating && (!label || !parsed)) {
        return null;
    }

    const context: ConversionContext = {
        epochMs: parsed?.epochMs ?? 0,
        kind: parsed?.kind ?? "instant",
        sourceOffsetMinutes: parsed?.sourceOffsetMinutes ?? null,
        viewerZone,
        accountZone,
        canonicalZone,
    };

    return (
        <AnimatePresence mode="wait">
            {isUpdating ? (
                <motion.p
                    key="fetching"
                    role="status"
                    className={cn(ROW_CLASS, className)}
                    {...fade}
                >
                    <Spinner aria-hidden="true" className="size-4 shrink-0" />
                    <span>Fetching latest data...</span>
                </motion.p>
            ) : (
                <motion.p
                    key="last-updated"
                    className={cn(ROW_CLASS, className)}
                    {...fade}
                >
                    <IconInfoCircle
                        stroke={2}
                        className="-mt-px inline-block size-4 shrink-0"
                    />
                    <span>
                        The information available on this page was retrieved
                        from the database{" "}
                        <ConversionTooltip context={context} locale={locale}>
                            <time
                                dateTime={toIsoString(context.epochMs)}
                                className="text-nowrap font-semibold text-inherit leading-inherit"
                            >
                                {label?.text}
                            </time>
                        </ConversionTooltip>
                        . It represents the data held by Automation at the time
                        it was retrieved. It is <i className="underline">not</i>{" "}
                        a real-time copy of Hi Bob, and may not reflect the most
                        recent changes.
                    </span>
                </motion.p>
            )}
        </AnimatePresence>
    );
};
