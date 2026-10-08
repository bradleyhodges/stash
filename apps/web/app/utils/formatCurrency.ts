export const formatCurrency = (amount: number, precision = 2) => {
    return new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency: "AUD",
        minimumFractionDigits: precision,
        maximumFractionDigits: precision,
    }).format(amount);
};
