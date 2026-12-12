import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { createMatcher, type Rule } from "@repo/txn-merchant";
import {
    applyImportedMerchantCorrections,
    previewMerchantCorrection,
    readLocalMerchantCorrection,
    saveMerchantCorrection,
    searchLocalMerchantCorrections,
    undoMerchantCorrection,
} from "../merchants/corrections";
import { applyMerchantRules, bundledCatalogue } from "../merchants/rules";
import {
    closeDatabase,
    inTransaction,
    lockOwner,
    type Transaction,
} from "../transaction";

const owner = "merchant-test-owner";
const otherOwner = "merchant-test-other";
const description = "POS COPPERLEAF COFFEE PERTH";

test("owner corrections survive bank replays, match a single account and undo safely", async () => {
    const url = process.env.DATABASE_URL;
    assert.ok(
        url &&
            ["localhost", "127.0.0.1"].includes(new URL(url).hostname) &&
            new URL(url).pathname === "/merchant_corrections_test",
        "Migrate a disposable local merchant_corrections_test database",
    );

    try {
        const {
            connection,
            first,
            second,
            other,
            seed,
            automatic,
            known,
            unrelated,
            foreign,
        } = await inTransaction(async (sql) => {
            await sql`insert into stash."user"(id,email,username)
                values (${owner},'test-owner@example.invalid',${owner}),(${otherOwner},'test-other@example.invalid',${otherOwner})`;
            const [{ id: connection }] = await sql<{ id: string }[]>`
                insert into stash.user_redbark ("user",remote_id) values (${owner},'private-connection') returning id`;
            const [{ id: other }] = await sql<{ id: string }[]>`
                insert into stash.user_redbark ("user",remote_id) values (${otherOwner},'other-connection') returning id`;
            const [{ id: first }, { id: second }, { id: third }] = await sql<
                { id: string }[]
            >`
                insert into stash.redbark_account ("user",user_redbark_id,remote_id)
                values (${owner},${connection},'account-one'),(${owner},${connection},'account-two'),(${otherOwner},${other},'account-three') returning id`;
            const seed = await addTransaction(
                sql,
                connection,
                first,
                "seed",
                "Copperleaf Coffee",
            );
            const automatic = await addTransaction(
                sql,
                connection,
                first,
                "automatic",
                "Copperleaf Coffee",
            );
            const known = await addTransaction(
                sql,
                connection,
                first,
                "known",
                "Existing Merchant",
            );
            const unrelated = await addTransaction(
                sql,
                connection,
                second,
                "unrelated",
                "Copperleaf Coffee",
            );
            const foreign = await addTransaction(
                sql,
                other,
                third,
                "foreign",
                "Copperleaf Coffee",
            );
            await sql`update stash.merchant set identity='{"brand":"Existing Merchant"}'::jsonb
                where id=(select merchant_id from stash.redbark_transaction where id=${known})`;

            return {
                connection,
                first,
                second,
                other,
                seed,
                automatic,
                known,
                unrelated,
                foreign,
            };
        });
        const identity = {
            connectionId: connection,
            accountId: first,
            transactionId: seed,
        };
        const preview = await previewMerchantCorrection(
            owner,
            identity,
            "Copperleaf Coffee",
        );
        assert.equal(preview.transaction.amountMinor, "-1999");
        assert.equal(preview.transaction.previousMerchantId, null);
        assert.equal(preview.similarCount, 1);
        assert.deepEqual(
            preview.reviewableTransactions.map(({ id }) => id),
            [known],
        );
        await assert.rejects(
            previewMerchantCorrection(otherOwner, identity),
            /unavailable/,
        );

        const requestId = randomUUID();
        const command = {
            ...identity,
            requestId,
            merchant: { name: "Copperleaf Coffee" },
            applyToSimilar: true,
            reviewedTransactionIds: [known],
        };
        await assert.rejects(
            saveMerchantCorrection(owner, {
                ...command,
                reviewedTransactionIds: [unrelated],
            }),
            /Review the selected transactions again/,
        );
        const sent: string[] = [];
        const saved = await saveMerchantCorrection(
            owner,
            command,
            async (input) => {
                assert.equal(input.transaction.description, description);
                assert.equal(input.transaction.amountMinor, "-1999");
                assert.equal(input.transaction.previousMerchantId, null);
                assert.equal(input.ownerId, owner);
                sent.push(input.merchantId);
            },
        );
        assert.equal(saved.similarCount, 2);
        assert.deepEqual(
            await saveMerchantCorrection(owner, command, async () => {
                assert.fail(
                    "An idempotent replay cannot send a second contribution",
                );
            }),
            saved,
        );
        assert.deepEqual(sent, [saved.merchantId]);
        assert.equal(
            (await readLocalMerchantCorrection(owner, saved.merchantId))?.name,
            "Copperleaf Coffee",
        );
        assert.equal(
            await readLocalMerchantCorrection(otherOwner, saved.merchantId),
            null,
        );
        assert.deepEqual(
            await searchLocalMerchantCorrections(otherOwner, "Copperleaf"),
            [],
        );

        const later = await inTransaction(async (sql) => {
            const later = await addTransaction(
                sql,
                connection,
                first,
                "later",
                "Copperleaf Coffee",
            );
            await applyImportedMerchantCorrections(sql, {
                sourceAccountId: "private-connection",
                accountId: "account-one",
                ids: ["later"],
            });
            await sql`update stash.redbark_transaction set payload=jsonb_set(payload,'{description}','"CHANGED PROVIDER TEXT"') where id=${seed}`;

            return later;
        });
        const merged = await inTransaction(async (sql) => {
            await lockOwner(sql, owner);
            const target = await addTransaction(
                sql,
                connection,
                second,
                "seed",
                "Copperleaf Coffee",
            );
            const [row] = await sql<
                { merged: boolean }[]
            >`select stash.merge_merchant_corrected_redbark_transaction(
                ${owner},${connection},${seed},${target}) as merged`;
            assert.equal(row.merged, true);

            return target;
        });
        const linked = await inTransaction(
            (sql) => sql<
                { id: string; merchant_correction_id: string | null }[]
            >`
            select id,merchant_correction_id from stash.redbark_transaction
            where user_redbark_id in ${sql([connection, other])} order by id`,
        );
        assert.deepEqual(
            new Set(
                linked
                    .filter(
                        (row) =>
                            row.merchant_correction_id === saved.correctionId,
                    )
                    .map((row) => row.id),
            ),
            new Set([seed, automatic, known, later, merged]),
        );
        assert.equal(
            linked.find((row) => row.id === foreign)?.merchant_correction_id,
            null,
        );
        assert.deepEqual(
            (await previewMerchantCorrection(owner, identity)).activeCorrection,
            { id: saved.correctionId, requestId },
        );

        const untouched = await addOnSecondAccount(connection, second);
        assert.notEqual(untouched, later);
        await assert.rejects(
            undoMerchantCorrection(otherOwner, saved.correctionId),
            /unavailable/,
        );
        await undoMerchantCorrection(owner, saved.correctionId);
        await undoMerchantCorrection(owner, saved.correctionId);
        const remaining = await inTransaction(
            (sql) => sql`select id from stash.redbark_transaction
            where merchant_correction_id=${saved.correctionId}`,
        );
        assert.equal(remaining.length, 0);
        assert.equal(
            (await previewMerchantCorrection(owner, identity)).activeCorrection,
            null,
        );
    } finally {
        await closeDatabase();
    }
});

test("public fallback preserves historical Pro assignments and uses public data for new matches", async () => {
    try {
        const original = await inTransaction(async (sql) => {
            const [{ id: connection }] = await sql<{ id: string }[]>`
                insert into stash.user_redbark ("user",remote_id) values (${owner},'pro-history-profile') returning id`;
            const [{ id: account }] = await sql<{ id: string }[]>`
                insert into stash.redbark_account ("user",user_redbark_id,remote_id)
                values (${owner},${connection},'pro-history-account') returning id`;
            const previous = await addTransaction(
                sql,
                connection,
                account,
                "pro-past",
                "Unmatched",
            );
            const proVersion = "d".repeat(64);
            const publicVersion = "e".repeat(64);
            await sql`insert into stash.merchant_catalogue_generation (matching_version,channel)
                values (${proVersion},'pro'),(${publicVersion},'public')`;
            const common = {
                priority: 10,
                match: { description: { eq: description }, debit: true },
                identity: { brand: "Copperleaf Coffee" },
            };
            const proRule: Rule = { ...common, id: "copperleaf-coffee-pro" };
            const publicRule: Rule = {
                ...common,
                id: "copperleaf-coffee-public",
            };
            const stableId = "merchant_copperleaf";
            const scope = {
                sourceAccountId: "pro-history-profile",
                accountId: "pro-history-account",
                ids: ["pro-past"],
            };

            await applyMerchantRules(sql, 10, scope, {
                ...bundledCatalogue,
                channel: "pro",
                version: proVersion,
                match: createMatcher([proRule]),
                hostedMerchants: { [proRule.id]: { id: stableId } },
            });
            // A provider replay changes metadata but preserves a valid decision from paid data
            await sql`update stash.redbark_transaction set payload=jsonb_set(payload,'{reference}','"new reference"')
                where id=${previous}`;
            const current = await addTransaction(
                sql,
                connection,
                account,
                "public-new",
                "Unmatched",
            );
            await applyMerchantRules(
                sql,
                10,
                { ...scope, ids: ["pro-past", "public-new"] },
                {
                    ...bundledCatalogue,
                    channel: "public",
                    version: publicVersion,
                    match: createMatcher([publicRule]),
                    hostedMerchants: { [publicRule.id]: { id: stableId } },
                },
            );
            const assignments = await sql<
                { id: string; version: string; lookup_key: string }[]
            >`
                select t.id,t.merchant_rule_version as version,m.lookup_key from stash.redbark_transaction t
                join stash.merchant m on m.id=t.merchant_id where t.id in ${sql([previous, current])}`;
            assert.deepEqual(
                assignments.find(({ id }) => id === previous),
                {
                    id: previous,
                    version: proVersion,
                    lookup_key: `hosted:${stableId}`,
                },
            );
            assert.deepEqual(
                assignments.find(({ id }) => id === current),
                {
                    id: current,
                    version: publicVersion,
                    lookup_key: `hosted-public:${stableId}`,
                },
            );

            return {
                connectionId: connection,
                accountId: account,
                transactionId: previous,
            };
        });
        const { transaction } = await previewMerchantCorrection(
            owner,
            original,
        );
        assert.equal(transaction.previousMerchantId, "merchant_copperleaf");
        assert.equal(transaction.amountMinor, "-1999");

        await saveMerchantCorrection(
            owner,
            {
                ...original,
                requestId: randomUUID(),
                merchant: {
                    name: "Different Coffee",
                    remoteId: "merchant_proposal",
                },
                applyToSimilar: false,
            },
            async (context) => {
                assert.equal(
                    context.transaction.previousMerchantId,
                    "merchant_copperleaf",
                );
                assert.equal(context.transaction.amountMinor, "-1999");
            },
        );
        const updated = await previewMerchantCorrection(owner, original);
        assert.equal(updated.transaction.previousMerchantId, null);
    } finally {
        await closeDatabase();
    }
});

/** Creates a posted provider row for a live account without involving hosted services. */
const addTransaction = async (
    sql: Transaction,
    connection: string,
    account: string,
    remoteId: string,
    merchant: string,
): Promise<string> => {
    const [{ id }] = await sql<{ id: string }[]>`
        insert into stash.redbark_transaction (user_redbark_id,account_id,remote_id,payload,observed_at,changed_at)
        values (${connection},${account},${remoteId},${sql.json({
            description,
            merchant_name: merchant,
            status: "posted",
            date: "2026-01-02",
            amount: { amount: -1999, currency: "AUD" },
        })},now(),now()) returning id`;
    return id;
};

/** Asserts that a later import on a different account leaves its ordinary merchant unchanged. */
const addOnSecondAccount = async (
    connection: string,
    account: string,
): Promise<string> =>
    inTransaction(async (sql) => {
        const id = await addTransaction(
            sql,
            connection,
            account,
            "other-later",
            "Copperleaf Coffee",
        );
        await applyImportedMerchantCorrections(sql, {
            sourceAccountId: "private-connection",
            accountId: "account-two",
            ids: ["other-later"],
        });
        const [row] = await sql<{ merchant_correction_id: string | null }[]>`
            select merchant_correction_id from stash.redbark_transaction where id=${id}`;
        assert.equal(row.merchant_correction_id, null);
        return id;
    });
