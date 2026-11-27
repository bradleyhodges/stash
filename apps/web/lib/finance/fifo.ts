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

/** Number's decimal representation is the input contract; exact counters preserve mixed-scale lots. */
function decimalUnits(value: number): {
    coefficient: bigint;
    decimals: number;
} {
    const [mantissa, exponent = "0"] = value.toString().split("e");
    const fraction = mantissa.split(".")[1] ?? "";
    const decimals = fraction.length - Number(exponent);
    const coefficient = BigInt(mantissa.replace(".", ""));

    return decimals < 0
        ? { coefficient: coefficient * 10n ** BigInt(-decimals), decimals: 0 }
        : { coefficient, decimals };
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
    const unitParts = trades.map((trade) => decimalUnits(trade.units));
    const decimals = Math.max(0, ...unitParts.map((parts) => parts.decimals));
    const factor = 10n ** BigInt(decimals);
    const quantities = new Map(
        trades.map((trade, index) => [
            trade.id,
            unitParts[index].coefficient *
                10n ** BigInt(decimals - unitParts[index].decimals),
        ]),
    );
    const toUnits = (quantity: bigint) => Number(quantity) / Number(factor);
    const holdings = new Map<string, OpenLot[]>();
    const sales: FifoSale[] = [];
    for (const trade of [...trades].sort((left, right) =>
        left.date.localeCompare(right.date),
    )) {
        const open = holdings.get(trade.holdingId) ?? [];
        holdings.set(trade.holdingId, open);
        const quantity = quantities.get(trade.id)!;
        if (trade.side === "buy") {
            open.push({
                trade,
                units: quantity,
                unitCost:
                    (trade.units * trade.price + trade.fees) / trade.units,
            });
            continue;
        }
        const available = open.reduce((sum, lot) => sum + lot.units, 0n);
        // Only a near-equal oversell gets numeric-input tolerance; unrelated inventory cannot enlarge it.
        const tolerance = Number.EPSILON * trade.units * 4;
        if (quantity > available && toUnits(quantity - available) > tolerance)
            throw new RangeError(
                `Trade ${trade.id} sells more units than the recorded acquisitions.`,
            );
        const netProceeds = trade.units * trade.price - trade.fees;
        // biome-ignore lint/complexity/useMathMinMax: Math.min cannot compare bigint quantities.
        let required = quantity < available ? quantity : available;
        let allocatedProceeds = 0;
        const lots: FifoLot[] = [];
        for (const lot of open) {
            if (required === 0n) break;
            // biome-ignore lint/complexity/useMathMinMax: Lot matching must retain bigint precision.
            const matched = required < lot.units ? required : lot.units;
            if (matched === 0n) continue;
            const units = toUnits(matched);
            const costBase = units * lot.unitCost;
            // The final match receives the residual so lot proceeds reconcile to the disposal total.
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
            currency: currencies.get(holdingId)!,
            units: toUnits(lots.reduce((sum, lot) => sum + lot.units, 0n)),
            costBase: lots.reduce(
                (sum, lot) => sum + toUnits(lot.units) * lot.unitCost,
                0,
            ),
        })),
    };
}
