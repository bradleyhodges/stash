import {
    type MaskitoOptions,
    maskitoInitialCalibrationPlugin,
} from "@maskito/core";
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

const _maskMoneyNoDecimal = withInitialCalibration({
    ...moneyNumberParams,
    maximumFractionDigits: 0,
});

const _maskMoney = withInitialCalibration({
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

export const productKeyMaskFormat = [
    ...Array.from<RegExp>({ length: 5 }).fill(/[A-Za-z0-9]/),
    "-",
    ...Array.from<RegExp>({ length: 5 }).fill(/[A-Za-z0-9]/),
    "-",
    ...Array.from<RegExp>({ length: 5 }).fill(/[A-Za-z0-9]/),
    "-",
    ...Array.from<RegExp>({ length: 5 }).fill(/[A-Za-z0-9]/),
    "-",
    ...Array.from<RegExp>({ length: 5 }).fill(/[A-Za-z0-9]/),
];

export const productKeyMask = (options?: MaskitoOptions) => {
    return {
        mask: productKeyMaskFormat,
        plugins: [
            ...(options?.plugins || []),
            maskitoInitialCalibrationPlugin(),
        ],
    };
};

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
