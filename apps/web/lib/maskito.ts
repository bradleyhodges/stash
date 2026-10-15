import { maskitoInitialCalibrationPlugin } from "@maskito/core";
import { type MaskitoNumberParams, maskitoNumber } from "@maskito/kit";

const moneyNumberParams = {
    thousandSeparator: ",",
    decimalSeparator: ".",
    min: 0,
} satisfies MaskitoNumberParams;

const withInitialCalibration = (params: MaskitoNumberParams) => {
    const options = maskitoNumber(params);
    return {
        ...options,
        plugins: [...options.plugins, maskitoInitialCalibrationPlugin()],
    };
};

export const maskMoneyNoDecimal = withInitialCalibration({
    ...moneyNumberParams,
    maximumFractionDigits: 0,
});

export const maskMoney = withInitialCalibration({
    ...moneyNumberParams,
    maximumFractionDigits: 2,
});

export const parseMoney = (value: string) =>
    Number(value.replaceAll(moneyNumberParams.thousandSeparator, ""));

/** Format numbers without clamping stored values; range errors remain visible. */
export const numberMask = (
    decimals: number,
    grouped = true,
    forcedPrecision: number | null = null,
) =>
    withInitialCalibration({
        thousandSeparator: grouped ? "," : "",
        decimalSeparator: ".",
        minusSign: "-",
        maximumFractionDigits: decimals,
        ...(forcedPrecision !== null && {
            minimumFractionDigits: forcedPrecision,
        }),
    });

/** Text masks need the range checks that native number inputs normally provide. */
export function numericValidity(
    value: string,
    label: string,
    min?: string | number,
    max?: string | number,
) {
    if (!value.trim()) return "";
    const number = parseMoney(value);
    if (!Number.isFinite(number))
        return `Enter a valid ${label.toLowerCase()}.`;
    if (min !== undefined && number < Number(min))
        return `Enter ${Number(min).toLocaleString("en-AU")} or more.`;
    if (max !== undefined && number > Number(max))
        return `Enter ${Number(max).toLocaleString("en-AU")} or less.`;
    return "";
}
