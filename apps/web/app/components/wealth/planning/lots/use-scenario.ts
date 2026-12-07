"use client";

import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";
import { useInstanceIdentity } from "@/app/context/instance-config";
import type { FifoResult } from "@/lib/finance/fifo";
import { calculateFifo, type FifoTrade } from "@/lib/finance/fifo";
import { scenarioResult } from "../scenario-result";

type LotsScenario = {
    currency: string;
    trades: FifoTrade[];
    setTrades: Dispatch<SetStateAction<FifoTrade[]>>;
    confirmed: boolean;
    setConfirmed: (complete: boolean) => void;
    nextId: number;
    setNextId: Dispatch<SetStateAction<number>>;
    update: <Key extends keyof FifoTrade>(
        id: string,
        key: Key,
        value: FifoTrade[Key],
    ) => void;
    calculation: ReturnType<typeof scenarioResult<FifoResult>> | null;
    summary: FifoResult["summary"][number] | undefined;
};

/** Keep one complete local trade history in the currency selected when the page opened. */
export const useLotsScenario = (): LotsScenario => {
    const { currency: defaultCurrency } = useInstanceIdentity();
    const [currency] = useState(defaultCurrency);
    const [trades, setTrades] = useState<FifoTrade[]>([]);
    const [confirmedHistory, setConfirmedHistory] = useState<
        FifoTrade[] | null
    >(null);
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
    const confirmed = confirmedHistory === trades;
    const setConfirmed = (complete: boolean): void => {
        setConfirmedHistory(complete ? trades : null);
    };
    const calculation =
        confirmed && trades.length
            ? scenarioResult(() =>
                  calculateFifo(trades, { historyComplete: confirmed }),
              )
            : null;
    const summary = calculation?.result?.summary[0];

    return {
        currency,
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
};

export type LotsScenarioState = ReturnType<typeof useLotsScenario>;
