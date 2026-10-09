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
