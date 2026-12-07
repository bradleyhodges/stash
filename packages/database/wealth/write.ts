import "server-only";

import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import type { WealthCommand } from "@repo/shared/wealth/types";
import { selectHoldingPriceSource } from "../market/holdings";
import { DomainError } from "../query";
import { inTransaction, lockOwner, type Transaction } from "../transaction";
import { saveAccountNickname } from "./account-nicknames";
import { writeAsset } from "./assets";
import {
    recordDividend,
    recordSuperContribution,
    recordTrade,
    saveSuperAccount,
    updatePrice,
} from "./investments";
import {
    archiveLiability,
    recordLiabilityPayment,
    saveLiability,
} from "./liabilities";
import { lockMetalValuations } from "./metals/repository";
import { savePlanning, writeBudget, writeGoal } from "./planning";
import { captureSnapshot } from "./snapshots";

const MAX_WEALTH_UPDATES_PER_MINUTE = 60;

type WealthWriteResult = { success: true; id: string };

/** Visible routing only: each domain owns its queries and validation in a named module. */
const dispatch = async (
    sql: Transaction,
    user: string,
    command: WealthCommand,
    options: WealthWriteOptions,
): Promise<string> => {
    switch (command.action) {
        case "investment.pricing":
            return selectHoldingPriceSource(
                sql,
                user,
                command.id,
                command.source,
            );
        case "account.nickname":
            return saveAccountNickname(sql, user, command);
        case "asset.create":
        case "asset.update":
        case "asset.archive":
        case "asset.value":
            return writeAsset(sql, user, command, options);
        case "liability.create":
            return saveLiability(sql, user, command.liability);
        case "liability.update":
            return saveLiability(sql, user, command.liability, command.id);
        case "liability.archive":
            return archiveLiability(sql, user, command.id);
        case "liability.payment":
            return recordLiabilityPayment(sql, user, command);
        case "budget.create":
        case "budget.update":
        case "budget.archive":
            return writeBudget(sql, user, command);
        case "investment.trade":
            return recordTrade(sql, user, command);
        case "investment.price":
            return updatePrice(sql, user, command);
        case "investment.dividend":
            return recordDividend(sql, user, command);
        case "super.create":
        case "super.update":
            return saveSuperAccount(sql, user, command);
        case "super.contribution":
            return recordSuperContribution(sql, user, command);
        case "goal.create":
        case "goal.update":
        case "goal.archive":
            return writeGoal(sql, user, command);
        case "planning.save":
            return savePlanning(sql, user, command);
        case "snapshot.create":
            return captureSnapshot(sql, user, command.date);
    }
};

/** Retries, rate checks, ledger entries and aggregate changes commit or roll back together. */
export const writeWealthInTransaction = async (
    sql: Transaction,
    user: string,
    command: WealthCommand,
    options: WealthWriteOptions = {},
): Promise<WealthWriteResult> => {
    // Acquire the metal lock before the owner lock to match the quote history lock order
    if (
        "asset" in command
            ? command.asset.kind === "other"
            : "kind" in command && command.kind === "other"
    )
        await lockMetalValuations(sql);
    await lockOwner(sql, user);

    // Retain the advisory lock for older application instances and the snapshot scheduler
    await sql`select pg_advisory_xact_lock(hashtextextended(${`wealth:${user}`},0))`;

    // Replay a completed request before it consumes another mutation slot
    const body = sql.json(JSON.parse(JSON.stringify(command)));
    const [existing] = await sql<
        { matches: boolean; result: WealthWriteResult }[]
    >`select command=${body} as matches,result from stash.wealth_request where "user"=${user} and request_id=${command.requestId}`;
    if (existing) {
        if (!existing.matches)
            throw new DomainError(
                "Request key was already used with different data",
            );

        return existing.result;
    }

    const [{ count }] = await sql<
        { count: number }[]
    >`select count(*)::int as count from stash.wealth_request where "user"=${user} and created_at>now()-interval '1 minute'`;
    if (count >= MAX_WEALTH_UPDATES_PER_MINUTE)
        throw new DomainError(
            "Too many updates; wait a minute and try again",
            429,
        );

    const result: WealthWriteResult = {
        success: true,
        id: await dispatch(sql, user, command, options),
    };

    // Commit the resource change and the replay result together
    await sql`insert into stash.wealth_request("user",request_id,command,result) values(${user},${command.requestId},${body},${sql.json(result)})`;

    return result;
};

/** Server-owned permissions supplied only after fresh subscription verification. */
export interface WealthWriteOptions {
    allowPropertyAutomation?: boolean;
}

/** Validate untrusted commands before entering the owner-serialized transaction. */
export const writeWealth = async (
    user: string,
    command: WealthCommand,
    options: WealthWriteOptions = {},
): Promise<WealthWriteResult> => {
    const parsed = wealthCommandSchema.safeParse(command);
    if (!parsed.success)
        throw new DomainError("Check the amounts and required fields", 400);

    return inTransaction(
        (sql) => writeWealthInTransaction(sql, user, parsed.data, options),
        command.action === "snapshot.create"
            ? "repeatable read"
            : "read committed",
    );
};
