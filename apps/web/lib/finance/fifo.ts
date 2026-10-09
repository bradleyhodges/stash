import { heldOverTwelveMonths, parseDateOnly } from "./dates";
import { boundedNumber } from "./validation";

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
export interface FifoLot {
    acquisitionId: string;
    acquired: string;
    units: number;
    costBase: number;
    netProceeds: number;
    gain: number;
    /** Holding period only; other CGT eligibility conditions are not inferred. */
    heldOverTwelveMonths: boolean;
}
export interface FifoSale {
    tradeId: string;
    holdingId: string;
    currency: string;
    date: string;
    netProceeds: number;
    costBase: number;
    gain: number;
    lots: FifoLot[];
}
export interface FifoSummary {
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
    units: number;
    unitCost: number;
}

/** Complete history only. Sort dates ascending; caller order explicitly resolves trades on the same day.
 * Brokerage enters buy cost and reduces sale proceeds. No discount or tax-year loss offsets are applied.
 */
export function calculateFifo(
    trades: readonly FifoTrade[],
    options: { historyComplete: boolean },
): FifoResult {
    if (!options.historyComplete)
        throw new RangeError(
            "FIFO requires the complete acquisition and disposal history, not a paginated subset.",
        );
    if (trades.length > 10_000)
        throw new RangeError("FIFO supports up to 10,000 trades per scenario.");
    const ids = new Set<string>();
    const currencies = new Map<string, string>();
    for (const trade of trades) {
        if (!trade.id || ids.has(trade.id))
            throw new RangeError("Each trade must have a unique ID.");
        ids.add(trade.id);
        if (!trade.holdingId || !/^[A-Z]{3}$/.test(trade.currency))
            throw new RangeError(
                "Each holding requires an ID and three-letter currency.",
            );
        if (
            currencies.has(trade.holdingId) &&
            currencies.get(trade.holdingId) !== trade.currency
        )
            throw new RangeError(
                "A holding's currency cannot change across trades.",
            );
        currencies.set(trade.holdingId, trade.currency);
        if (trade.side !== "buy" && trade.side !== "sell")
            throw new RangeError("Select a buy or sell trade.");
        boundedNumber(trade.units, "Units", 1e-10, 1e12);
        boundedNumber(trade.price, "Unit price");
        boundedNumber(trade.fees, "Brokerage");
        parseDateOnly(trade.date);
        if (trade.date < "1999-09-22")
            throw new RangeError(
                "Pre-22 September 1999 acquisitions and indexation are outside this FIFO scenario.",
            );
        if (trade.units * trade.price > 1e12)
            throw new RangeError(
                "Trade value exceeds the supported calculation range.",
            );
    }
    const holdings = new Map<string, OpenLot[]>();
    const sales: FifoSale[] = [];
    for (const trade of [...trades].sort((left, right) =>
        left.date.localeCompare(right.date),
    )) {
        const open = holdings.get(trade.holdingId) ?? [];
        holdings.set(trade.holdingId, open);
        if (trade.side === "buy") {
            open.push({
                trade,
                units: trade.units,
                unitCost:
                    (trade.units * trade.price + trade.fees) / trade.units,
            });
            continue;
        }
        const available = open.reduce((sum, lot) => sum + lot.units, 0);
        // A machine-precision tolerance accommodates arithmetic such as 0.1 + 0.2 only.
        const tolerance =
            Number.EPSILON * Math.max(available, trade.units) * 16;
        if (trade.units - available > tolerance)
            throw new RangeError(
                `Trade ${trade.id} sells more units than the recorded acquisitions.`,
            );
        const netProceeds = trade.units * trade.price - trade.fees;
        let required = Math.min(trade.units, available);
        const lots: FifoLot[] = [];
        for (const lot of open) {
            if (required <= 0) break;
            const units = Math.min(required, lot.units);
            if (units <= 0) continue;
            const costBase = units * lot.unitCost;
            const proceeds = netProceeds * (units / trade.units);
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
            lot.units -= units;
            required -= units;
            if (required <= tolerance) required = 0;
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
        remaining: [...holdings].map(([holdingId, lots]) => ({
            holdingId,
            currency: currencies.get(holdingId) as string,
            units: lots.reduce((sum, lot) => sum + lot.units, 0),
            costBase: lots.reduce(
                (sum, lot) => sum + lot.units * lot.unitCost,
                0,
            ),
        })),
    };
}
