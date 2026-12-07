import type { RedbarkClient } from "../client.ts";
import type { Account, Input, Money, Transaction } from "../types.ts";

interface VerifiedTypes {
    account: Account;
    transaction: Transaction;
    money: Money;
}

/**
 * Exercise generated SDK input and output types in the compiler.
 *
 * @param client - Provides the method signatures under test.
 *
 * @returns Representative inferred output values.
 *
 * @remarks This fixture is type-checked without being executed.
 */
export const verifyTypes = async (
    client: RedbarkClient,
): Promise<VerifiedTypes> => {
    // Check that valid calls infer the expected resource and pagination types
    const account: Account = await client.getMe();
    const transaction: Transaction = await client.getTransaction({
        path: { id: "txn_x" },
        query: { account: "acct_x" },
    });
    const money: Money = { amount: 1234, currency: "aud" };
    const input: Input<"list_syncs"> = {
        query: { status: ["failed"], "include[]": ["latest_run"] },
    };
    await client.listSyncs(input);
    for await (const item of client.iterate("list_transactions")) {
        const typed: Transaction = item;
        void typed;
    }

    // Check that required inputs and pagination restrictions are enforced
    // @ts-expect-error Required transaction account context cannot be omitted.
    await client.getTransaction({ path: { id: "txn_x" } });
    // @ts-expect-error Required path cannot be omitted.
    await client.getSync();
    // @ts-expect-error Required create body cannot be omitted.
    await client.createSync();
    // @ts-expect-error Unknown operation.
    await client.request("made_up");
    // @ts-expect-error Mutations cannot be paginated.
    client.pages("create_sync");
    // @ts-expect-error Non-list GETs cannot be paginated.
    client.iterate("get_me");
    // @ts-expect-error Required holdings account filter cannot be omitted.
    client.iterate("list_holdings");
    // @ts-expect-error Enum values retain the published contract.
    await client.listSyncs({ query: { enabled: "maybe" } });

    return { account, transaction, money };
};
