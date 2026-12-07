import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import type {
    TimeRangePeriod,
    TimeRangeValue,
} from "@/app/components/time-range-picker";
import {
    fromIsoDate,
    nextLocalDay,
    safeParseDate,
    toIsoDate,
    utcDayStart,
} from "@/lib/dateFormat";

const DEFAULT_PERIOD: TimeRangePeriod = "month";

const MILLISECONDS_PER_DAY = 86_400_000;

const PRESET_DAYS: Partial<Record<TimeRangePeriod, number>> = {
    day: 1,
    week: 7,
    month: 30,
    year: 365,
};

interface TimeRangeControls {
    value: TimeRangeValue;
    setValue: (value: TimeRangeValue) => void;
    apiParams: ApiDayParams;
    apiLibraryParams: ApiLibraryParams;
    apiDayParams: ApiDayParams;
}

/**
 * Keeps the time range in the URL and prepares bounds for the API consumers.
 *
 * @returns The picker controls and the date conventions used by session, library and day routes.
 */
export const useTimeRange = (): TimeRangeControls => {
    const [searchParams, setSearchParams] = useSearchParams();

    const value = useMemo<TimeRangeValue>(() => {
        const requestedPeriod = searchParams.get("period");
        const period = isTimeRangePeriod(requestedPeriod)
            ? requestedPeriod
            : DEFAULT_PERIOD;

        if (period !== "custom") return { period };

        // Accept date-only values alongside older links with full timestamps
        const [startDate, endDate] = [
            searchParams.get("from"),
            searchParams.get("to"),
        ].map(
            (param) => fromIsoDate(param) ?? safeParseDate(param) ?? undefined,
        );

        if (!startDate || !endDate || startDate > endDate)
            return { period: DEFAULT_PERIOD };

        return { period, startDate, endDate };
    }, [searchParams]);

    /**
     * Updates the time-range parameters and replaces the current history entry.
     *
     * @param newValue - The range now selected in the picker.
     */
    const setValue = useCallback(
        (newValue: TimeRangeValue): void => {
            setSearchParams(
                (prev) => {
                    const params = new URLSearchParams(prev);

                    params.set("period", newValue.period);

                    // Keep date parameters only while a complete custom range is selected
                    if (
                        newValue.period === "custom" &&
                        newValue.startDate &&
                        newValue.endDate
                    ) {
                        params.set("from", toIsoDate(newValue.startDate));
                        params.set("to", toIsoDate(newValue.endDate));
                    } else {
                        params.delete("from");
                        params.delete("to");
                    }

                    return params;
                },
                { replace: true },
            );
        },
        [setSearchParams],
    );

    // Include the last selected day by ending the session window at the next local midnight
    const apiParams = useMemo<ApiDayParams>(() => {
        if (value.period !== "custom" || !value.startDate || !value.endDate)
            return { period: value.period };

        return {
            period: value.period,
            startDate: value.startDate.toISOString(),
            endDate: nextLocalDay(value.endDate).toISOString(),
        };
    }, [value]);

    const apiLibraryParams = useMemo(() => toApiLibraryParams(value), [value]);
    const apiDayParams = useMemo(() => toApiDayParams(value), [value]);

    return { value, setValue, apiParams, apiLibraryParams, apiDayParams };
};

const isTimeRangePeriod = (value: string | null): value is TimeRangePeriod =>
    value === "day" ||
    value === "week" ||
    value === "month" ||
    value === "year" ||
    value === "all" ||
    value === "custom";

type ApiPeriod = "7d" | "30d" | "1y" | "all";

export interface ApiLibraryParams {
    period: ApiPeriod;
    startDate?: string;
    endDate?: string;
}

/**
 * Converts a selected range to the library's half-open UTC day window.
 *
 * @param value - The selected preset or inclusive pair of calendar dates.
 *
 * @returns Library parameters with an exclusive end when both dates are set.
 */
export const toApiLibraryParams = (value: TimeRangeValue): ApiLibraryParams => {
    const period = toApiPeriod(value);
    if (value.period !== "custom" || !value.startDate || !value.endDate)
        return { period };

    return {
        period,
        startDate: utcDayStart(value.startDate),
        endDate: utcDayStart(value.endDate, 1),
    };
};

/**
 * Maps picker presets to the library API's supported periods.
 *
 * @param value - The time range selected in the picker.
 *
 * @returns The library preset, defaulting to thirty days for unmapped modes.
 */
export const toApiPeriod = (value: TimeRangeValue): ApiPeriod => {
    switch (value.period) {
        case "week":
            return "7d";
        case "month":
            return "30d";
        case "year":
            return "1y";
        case "all":
            return "all";
        default:
            return "30d";
    }
};

interface ApiDayParams {
    period: TimeRangePeriod;
    startDate?: string;
    endDate?: string;
}

/**
 * Converts picked dates to UTC midnights for endpoints with an inclusive end day.
 *
 * @param value - The selected preset or inclusive pair of calendar dates.
 *
 * @returns The period and both UTC date bounds for a complete custom range.
 */
export const toApiDayParams = (value: TimeRangeValue): ApiDayParams => {
    if (value.period !== "custom" || !value.startDate || !value.endDate)
        return { period: value.period };

    return {
        period: value.period,
        startDate: utcDayStart(value.startDate),
        endDate: utcDayStart(value.endDate),
    };
};

export type DateWindow = { startDate: Date; endDate?: Date } | null;

/**
 * Resolves the History window from the API parameters.
 *
 * @param period - The selected period, including the unbounded all-time mode.
 * @param startDate - The custom window's inclusive start, when supplied.
 * @param endDate - The custom window's exclusive end, when supplied.
 *
 * @returns A custom window, an open-ended preset window, or null for all time.
 */
export const resolveWindow = (
    period: TimeRangePeriod,
    startDate: string | undefined,
    endDate: string | undefined,
): DateWindow => {
    if (startDate && endDate)
        return { startDate: new Date(startDate), endDate: new Date(endDate) };
    if (period === "all") return null;

    // Leave presets open-ended so refetches can include newly started sessions
    return {
        startDate: new Date(
            Date.now() - (PRESET_DAYS[period] ?? 30) * MILLISECONDS_PER_DAY,
        ),
    };
};
