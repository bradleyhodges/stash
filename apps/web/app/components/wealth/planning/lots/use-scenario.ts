"use client";
import { useState } from "react";

import { calculateFifo, type FifoTrade } from "@/lib/finance/fifo";

import { scenarioResult } from "../scenario-result";

export function useLotsScenario() {
    const [trades, setTrades] = useState<FifoTrade[]>([]);
    const [confirmed, setConfirmed] = useState(false);
    const [nextId, setNextId] = useState(1);
    const update = <K extends keyof FifoTrade>(
        id: string,
        key: K,
        value: FifoTrade[K],
    ) => {
        setTrades((current) =>
            current.map((trade) =>
                trade.id === id ? { ...trade, [key]: value } : trade,
            ),
        );
    };
    const calculation =
        confirmed && trades.length
            ? scenarioResult(() =>
                  calculateFifo(trades, { historyComplete: confirmed }),
              )
            : null;
    const summary = calculation?.result?.summary[0];

    return {
        trades,
        setTrades,
        confirmed,
        setConfirmed,
        nextId,
        setNextId,
        update,
        calculation,
        summary,
    };
}
export type LotsScenarioState = ReturnType<typeof useLotsScenario>;
