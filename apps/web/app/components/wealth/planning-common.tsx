"use client";
import { Checkbox } from "@repo/design-system/components/checkbox";

import type { ComponentProps } from "react";
import { useId } from "react";
import { money } from "@/lib/wealth/format";
import { NumberField } from "./form";

/** Blank numeric controls remain blank and block a scenario instead of silently becoming zero. */
export function PlanningNumber({
    value,
    label,
    step,
    onValueChange,
    ...props
}: Omit<
    ComponentProps<typeof NumberField>,
    "value" | "onChange" | "onValueChange"
> & {
    value: number;
    onValueChange: (value: number) => void;
}) {
    return (
        <NumberField
            decimals={String(step) === "1" ? 0 : 2}
            prefix={label.includes("AUD") ? "$" : undefined}
            suffix={label.endsWith("(%)") ? "%" : undefined}
            label={label.replace(/\s*\((AUD|%)\)$/, "")}
            grouped={String(step) !== "1"}
            min="0"
            max="1000000000000"
            inputMode="decimal"
            {...props}
            value={Number.isFinite(value) ? value : ""}
            onInput={(event) =>
                onValueChange(
                    event.currentTarget.value === ""
                        ? Number.NaN
                        : Number(event.currentTarget.value.replaceAll(",", "")),
                )
            }
        />
    );
}

export function PlanningCheck({
    label,
    checked,
    onChange,
    disabled = false,
}: {
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
}) {
    const id = useId();
    return (
        <label
            htmlFor={id}
            className="flex items-start gap-3 text-sm leading-6"
        >
            <Checkbox
                id={id}
                className="mt-1 size-4 shrink-0 focus-visible:outline-2 focus-visible:outline-primary"
                checked={checked}
                disabled={disabled}
                onCheckedChange={(checked) => onChange(checked)}
            />
            <span>{label}</span>
        </label>
    );
}

/** Convert invalid user scenarios into a visible message; results are never substituted with zero. */
export function scenarioResult<T>(
    calculate: () => T,
): { result: T; error: null } | { result: null; error: string } {
    try {
        return { result: calculate(), error: null };
    } catch (failure) {
        return {
            result: null,
            error:
                failure instanceof Error
                    ? failure.message
                    : "Check your scenario inputs.",
        };
    }
}

export function PlanningError({ message }: { message: string | null }) {
    return message ? (
        <p
            role="alert"
            className="border-destructive border-l-2 pl-4 text-destructive text-sm leading-6"
        >
            {message}
        </p>
    ) : null;
}

/** Compact SVG chart complements the readable projection tables; no external chart dependency. */
export function PlanningChart({
    points,
    target,
    label,
    secondaryLabel,
}: {
    points: { x: number; value: number; secondary?: number }[];
    target?: number;
    label: string;
    secondaryLabel?: string;
}) {
    const titleId = useId();
    if (points.length < 2) return null;
    const max = Math.max(
        1,
        target ?? 0,
        ...points.map((point) => Math.max(point.value, point.secondary ?? 0)),
    );
    const first = points[0].x;
    const last = points[points.length - 1].x;
    const x = (value: number) =>
        70 + ((value - first) / Math.max(1, last - first)) * 610;
    const y = (value: number) => 195 - (Math.max(0, value) / max) * 170;
    const path = (secondary = false) =>
        points
            .map(
                (point, index) =>
                    `${index ? "L" : "M"}${x(point.x).toFixed(2)} ${y(secondary ? (point.secondary ?? 0) : point.value).toFixed(2)}`,
            )
            .join(" ");
    return (
        <figure className="space-y-3 border border-kumo-line px-3 py-5 sm:px-5">
            <svg
                viewBox="0 0 720 230"
                role="img"
                aria-labelledby={titleId}
                className="w-full text-kumo-subtle"
            >
                <title id={titleId}>
                    {`${label}; ${points.length} projected points from ${first} to ${last}. Detailed values are in the projection table.`}
                </title>
                {[0, 0.5, 1].map((fraction) => (
                    <g key={fraction}>
                        <line
                            x1="70"
                            x2="680"
                            y1={y(max * fraction)}
                            y2={y(max * fraction)}
                            stroke="currentColor"
                            opacity="0.15"
                        />
                        <text
                            x="62"
                            y={y(max * fraction) + 4}
                            textAnchor="end"
                            fill="currentColor"
                            fontSize="11"
                        >
                            {new Intl.NumberFormat("en-AU", {
                                notation: "compact",
                                maximumFractionDigits: 1,
                            }).format(max * fraction)}
                        </text>
                    </g>
                ))}
                {target !== undefined && (
                    <g>
                        <line
                            x1="70"
                            x2="680"
                            y1={y(target)}
                            y2={y(target)}
                            stroke="currentColor"
                            strokeDasharray="5 5"
                        />
                        <text
                            x="680"
                            y={Math.max(15, y(target) - 7)}
                            textAnchor="end"
                            fill="currentColor"
                            fontSize="11"
                        >
                            Target {money(target)}
                        </text>
                    </g>
                )}
                <path
                    d={path()}
                    fill="none"
                    stroke="#114df7"
                    strokeWidth="2.5"
                />
                {secondaryLabel && (
                    <path
                        d={path(true)}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeDasharray="4 4"
                    />
                )}
                <text x="70" y="220" fill="currentColor" fontSize="11">
                    {first}
                </text>
                <text
                    x="680"
                    y="220"
                    textAnchor="end"
                    fill="currentColor"
                    fontSize="11"
                >
                    {last}
                </text>
            </svg>
            <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-kumo-subtle text-xs">
                <span className="flex items-center gap-2">
                    <span className="h-0.5 w-5 bg-primary" />
                    {label} · AUD
                </span>
                {secondaryLabel && <span>{secondaryLabel} · dashed</span>}
            </figcaption>
        </figure>
    );
}
