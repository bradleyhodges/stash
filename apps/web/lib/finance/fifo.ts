import { heldOverTwelveMonths, parseDateOnly } from "./dates";
import { boundedNumber } from "./validation";

const MAX_TRADES = 10_000;

const MIN_TRADE_UNITS = 1e-10;

const MAX_TRADE_UNITS = 1e12;

const MAX_TRADE_VALUE = 1e12;

const EARLIEST_TRADE_DATE = "1999-09-22";

export interface FifoTrade {
    id: string;
    holdingId: string;
    currency: string;
    side: "buy" | "sell";
    units: number;
    price: number;
    fees: number;
    date: string;
}

interface FifoLot {
    acquisitionId: string;
    acquired: string;
    units: number;
    costBase: number;
    netProceeds: number;
    gain: number;
    /** Holding period only; other CGT eligibility conditions are not inferred. */
    heldOverTwelveMonths: boolean;
}

interface FifoSale {
    tradeId: string;
    holdingId: string;
    currency: string;
    date: string;
    netProceeds: number;
    costBase: number;
    gain: number;
    lots: FifoLot[];
}

interface FifoSummary {
    currency: string;
    netProceeds: number;
    costBase: number;
    realisedGain: number;
    capitalGains: number;
    capitalLosses: number;
    longHeldGains: number;
}

export interface FifoResult {
    sales: FifoSale[];
    summary: FifoSummary[];
    remaining: {
        holdingId: string;
        currency: string;
        units: number;
        costBase: number;
    }[];
}

interface OpenLot {
    trade: FifoTrade;
    units: bigint;
    unitCost: number;
}

interface OpenHolding {
    currency: string;
    lots: OpenLot[];
}

/**
 * Matches each disposal against the earliest available acquisition lots.
 *
 * Same-day trades keep the caller's order. Brokerage increases the acquisition
 * cost and reduces disposal proceeds. The result precedes tax discounts and loss offsets.
 *
 * @param trades - The complete acquisition and disposal history for the holdings.
 * @param options - Whether the caller has confirmed that the trade history is complete.
 *
 * @returns The matched disposals, totals by currency and remaining cost base.
 *
 * @throws {RangeError} If the inputs are invalid, the history is incomplete or a sale exceeds available units.
 */
export const calculateFifo = (
    trades: readonly FifoTrade[],
    options: { historyComplete: boolean },
): FifoResult => {
    if (!options.historyComplete)
        throw new RangeError(
            "FIFO requires the complete acquisition and disposal history, not a paginated subset.",
        );
    if (trades.length > MAX_TRADES)
        throw new RangeError("FIFO supports up to 10,000 trades per scenario.");

    validateFifoTrades(trades);

    // Use the finest decimal scale in the history so fractional lots can be matched exactly
    const tradeUnits = trades.map((trade) => ({
        trade,
        ...decimalUnits(trade.units),
    }));
    const decimals = Math.max(0, ...tradeUnits.map((parts) => parts.decimals));
    const factor = 10n ** BigInt(decimals);
    const toUnits = (quantity: bigint): number =>
        Number(quantity) / Number(factor);

    // Stable sorting preserves the submitted order for trades on the same day
    tradeUnits.sort((left, right) =>
        left.trade.date.localeCompare(right.trade.date),
    );
    const holdings = new Map<string, OpenHolding>();
    const sales: FifoSale[] = [];

    for (const { trade, coefficient, decimals: tradeDecimals } of tradeUnits) {
        const holding = holdings.get(trade.holdingId) ?? {
            currency: trade.currency,
            lots: [],
        };
        holdings.set(trade.holdingId, holding);
        const open = holding.lots;
        const quantity = coefficient * 10n ** BigInt(decimals - tradeDecimals);

        if (trade.side === "buy") {
            open.push({
                trade,
                units: quantity,
                unitCost:
                    (trade.units * trade.price + trade.fees) / trade.units,
            });
            continue;
        }

        // Allow only rounding noise on an otherwise fully covered disposal
        const available = open.reduce((sum, lot) => sum + lot.units, 0n);
        const tolerance = Number.EPSILON * trade.units * 4;
        if (quantity > available && toUnits(quantity - available) > tolerance)
            throw new RangeError(
                `Trade ${trade.id} sells more units than the recorded acquisitions.`,
            );

        // Consume the oldest open lots and assign the final proceeds residual to the last match
        const netProceeds = trade.units * trade.price - trade.fees;
        let required = quantity < available ? quantity : available;
        let allocatedProceeds = 0;
        const lots: FifoLot[] = [];
        for (const lot of open) {
            if (required === 0n) break;
            const matched = required < lot.units ? required : lot.units;
            if (matched === 0n) continue;
            const units = toUnits(matched);
            const costBase = units * lot.unitCost;
            const proceeds =
                matched === required
                    ? netProceeds - allocatedProceeds
                    : netProceeds * (units / trade.units);
            allocatedProceeds += proceeds;
            lots.push({
                acquisitionId: lot.trade.id,
                acquired: lot.trade.date,
                units,
                costBase,
                netProceeds: proceeds,
                gain: proceeds - costBase,
                heldOverTwelveMonths: heldOverTwelveMonths(
                    lot.trade.date,
                    trade.date,
                ),
            });
            lot.units -= matched;
            required -= matched;
        }

        const costBase = lots.reduce((sum, lot) => sum + lot.costBase, 0);
        sales.push({
            tradeId: trade.id,
            holdingId: trade.holdingId,
            currency: trade.currency,
            date: trade.date,
            netProceeds,
            costBase,
            gain: netProceeds - costBase,
            lots,
        });
    }

    // Keep realised totals separate by currency and tax holding period
    const summary = new Map<string, FifoSummary>();
    for (const sale of sales) {
        const totals = summary.get(sale.currency) ?? {
            currency: sale.currency,
            netProceeds: 0,
            costBase: 0,
            realisedGain: 0,
            capitalGains: 0,
            capitalLosses: 0,
            longHeldGains: 0,
        };
        totals.netProceeds += sale.netProceeds;
        totals.costBase += sale.costBase;
        totals.realisedGain += sale.gain;
        for (const lot of sale.lots) {
            totals.capitalGains += Math.max(0, lot.gain);
            totals.capitalLosses += Math.max(0, -lot.gain);
            if (lot.heldOverTwelveMonths)
                totals.longHeldGains += Math.max(0, lot.gain);
        }
        summary.set(sale.currency, totals);
    }

    return {
        sales,
        summary: [...summary.values()],
        remaining: [...holdings].map(([holdingId, { currency, lots }]) => ({
            holdingId,
            currency,
            units: toUnits(lots.reduce((sum, lot) => sum + lot.units, 0n)),
            costBase: lots.reduce(
                (sum, lot) => sum + toUnits(lot.units) * lot.unitCost,
                0,
            ),
        })),
    };
};

/**
 * Checks trade identities, currency consistency and the supported calculation bounds.
 *
 * @param trades - The caller's acquisition and disposal history.
 *
 * @throws {RangeError} If a trade is invalid or uses a currency different from its holding.
 */
const validateFifoTrades = (trades: readonly FifoTrade[]): void => {
    const ids = new Set<string>();
    const currencies = new Map<string, string>();

    for (const trade of trades) {
        if (!trade.id || ids.has(trade.id))
            throw new RangeError("Each trade must have a unique ID.");
        ids.add(trade.id);

        // Each holding has a single denomination throughout the scenario
        if (!trade.holdingId || !/^[A-Z]{3}$/.test(trade.currency))
            throw new RangeError(
                "Each holding requires an ID and three-letter currency.",
            );
        const currency = currencies.get(trade.holdingId);
        if (currency !== undefined && currency !== trade.currency)
            throw new RangeError(
                "A holding's currency cannot change across trades.",
            );
        currencies.set(trade.holdingId, trade.currency);

        // Reject unsupported values before converting units to exact counters
        if (trade.side !== "buy" && trade.side !== "sell")
            throw new RangeError("Select a buy or sell trade.");
        boundedNumber(trade.units, "Units", MIN_TRADE_UNITS, MAX_TRADE_UNITS);
        boundedNumber(trade.price, "Unit price");
        boundedNumber(trade.fees, "Brokerage");
        parseDateOnly(trade.date);
        if (trade.date < EARLIEST_TRADE_DATE)
            throw new RangeError(
                "Pre-22 September 1999 acquisitions and indexation are outside this FIFO scenario.",
            );
        if (trade.units * trade.price > MAX_TRADE_VALUE)
            throw new RangeError(
                "Trade value exceeds the supported calculation range.",
            );
    }
};

/**
 * Splits the number's decimal representation without rounding through floating-point arithmetic.
 *
 * @param value - The validated trade quantity.
 *
 * @returns The integer coefficient and the number of decimal places it represents.
 */
const decimalUnits = (
    value: number,
): { coefficient: bigint; decimals: number } => {
    const [mantissa, exponent = "0"] = value.toString().split("e");
    const fraction = mantissa.split(".")[1] ?? "";
    const decimals = fraction.length - Number(exponent);
    const coefficient = BigInt(mantissa.replace(".", ""));

    return decimals < 0
        ? { coefficient: coefficient * 10n ** BigInt(-decimals), decimals: 0 }
        : { coefficient, decimals };
};
