"use client";

import { cn } from "cnfast";
import { Fragment, type ReactElement } from "react";

import {
    type ConversionContext,
    conversionRows,
    shouldOfferConversion,
} from "../../lib/time/conversion";
import { Tooltip, TooltipContent, TooltipTrigger } from "../tooltip";
import { useDisplayFormats } from "./display-format-provider";

/**
 * Rendered inside the tooltip's portal, so none of this work happens until the
 * reader actually opens it. Keeping it out of the parent render is what makes a
 * timestamp affordable on every row of a table.
 */
const ConversionTable = ({
    context,
    locale,
}: {
    context: ConversionContext;
    locale: string;
}) => {
    const display = useDisplayFormats();
    const rows = conversionRows(context, locale, display);
    const showsTime = rows.some((row) => row.time !== null);

    return (
        <div>
            <p className="mb-1.5 font-semibold">Time conversion</p>

            <div
                className={cn(
                    "grid items-baseline gap-x-3 gap-y-1",
                    showsTime
                        ? "grid-cols-[auto_1fr_auto_auto]"
                        : "grid-cols-[auto_1fr_auto]",
                )}
            >
                {rows.map((row) => (
                    <Fragment key={row.role}>
                        <span className="font-semibold">
                            {row.abbreviation}
                        </span>
                        <span className="opacity-60">{row.qualifier}</span>
                        {showsTime && (
                            <span className="text-right tabular-nums">
                                {row.time}
                            </span>
                        )}
                        <span className="text-right tabular-nums">
                            {row.date}
                        </span>
                    </Fragment>
                ))}
            </div>
        </div>
    );
};

export interface ConversionTooltipProps {
    context: ConversionContext;
    locale: string;
    children: ReactElement;
}

/**
 * Explains how an instant reads elsewhere, but only when it reads differently
 * somewhere the reader cares about. Unambiguous timestamps are handed straight
 * back, so they never pay for any of the tooltip's machinery.
 */
export const ConversionTooltip = ({
    context,
    locale,
    children,
}: ConversionTooltipProps) => {
    if (!shouldOfferConversion(context)) {
        return children;
    }

    return (
        <Tooltip>
            <TooltipTrigger render={children} />

            <TooltipContent className="px-3 py-2">
                <ConversionTable context={context} locale={locale} />
            </TooltipContent>
        </Tooltip>
    );
};
