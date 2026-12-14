import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { type TestContext, test } from "node:test";

import { createMatcher, type Rule } from "@repo/txn-merchant";
import { writeBillMatchingInTransaction } from "../budget-matching/write";
import { claimMerchant } from "../merchants/claim";
import {
    applyImportedMerchantCorrections,
    previewMerchantCorrection,
    readLocalMerchantCorrection,
    readMerchantCorrectionRequest,
    saveMerchantCorrection,
    searchLocalMerchantCorrections,
    undoMerchantCorrection,
} from "../merchants/corrections";
import { applyMerchantRules, bundledCatalogue } from "../merchants/rules";
import { merchantInTransaction } from "../merchants/write";
import { inTransaction, lockOwner, type Transaction } from "../transaction";
import { prepareMerchantDatabase } from "./merchant-fixture";

const owner = "merchant-test-owner";
const otherOwner = "merchant-test-other";
const description = "POS COPPERLEAF COFFEE PERTH";

/** Each test needs the same two owners without depending on execution order. */
const seedOwners = async (context: TestContext): Promise<void> => {
    await prepareMerchantDatabase(context);
    await inTransaction(async (sql) => {
        await sql`insert into stash."user"(id,email,username)
            values (${owner},'test-owner@example.invalid',${owner}),(${otherOwner},'test-other@example.invalid',${otherOwner})`;
    });
};

test("owner corrections survive bank replays, match a single account and undo safely", async (context) => {
    await seedOwners(context);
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
        preview.reviewableTransactions.map((row) => [row.id, row.automatic]),
        [
            [known, false],
            [automatic, true],
        ],
    );
    await assert.rejects(
        previewMerchantCorrection(otherOwner, identity),
        /unavailable/,
    );

    const requestId = randomUUID();
    const command = {
        ...identity,
        requestId,
        merchant: { name: "Copperleaf Coffee", locality: "Perth" },
        applyToSimilar: true,
        reviewedTransactionIds: [known],
        reviewedTransactionVersions: {
            [known]: preview.reviewableTransactions[0].version,
        },
    };
    await assert.rejects(
        saveMerchantCorrection(owner, {
            ...command,
            reviewedTransactionIds: [unrelated],
        }),
        /Review the selected transactions again/,
    );
    // A bank refresh must invalidate the earlier selection even when the signature is unchanged
    await inTransaction(async (sql) => {
        await sql`update stash.redbark_transaction set payload=jsonb_set(payload,'{date}','"2026-01-03"') where id=${known}`;
    });
    await assert.rejects(saveMerchantCorrection(owner, command), {
        status: 409,
    });
    const refreshed = await previewMerchantCorrection(
        owner,
        identity,
        command.merchant.name,
    );
    command.reviewedTransactionVersions[known] =
        refreshed.reviewableTransactions[0].version;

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
    assert.deepEqual(
        await readMerchantCorrectionRequest(owner, identity, requestId),
        saved,
    );
    await assert.rejects(
        readMerchantCorrectionRequest(otherOwner, identity, requestId),
        /unavailable/,
    );
    assert.equal(
        (await searchLocalMerchantCorrections(owner, "Copperleaf"))[0]
            ?.locality,
        "Perth",
    );

    // A stale tab may undo an intermediate decision before the latest one is undone
    const replace = (name: string) =>
        saveMerchantCorrection(owner, {
            ...identity,
            requestId: randomUUID(),
            merchant: { name },
            applyToSimilar: false,
        });
    const middle = await replace("Second Coffee");
    const last = await replace("Third Coffee");
    await undoMerchantCorrection(owner, middle.correctionId);
    await undoMerchantCorrection(owner, last.correctionId);
    assert.equal(
        (await previewMerchantCorrection(owner, identity)).activeCorrection?.id,
        saved.correctionId,
    );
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
        await sql`update stash.redbark_transaction set payload=jsonb_set(payload,'{reference}','"new reference"') where id=${automatic}`;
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
        (sql) => sql<{ id: string; merchant_correction_id: string | null }[]>`
            select id,merchant_correction_id from stash.redbark_transaction
            where user_redbark_id in ${sql([connection, other])} order by id`,
    );
    assert.deepEqual(
        new Set(
            linked
                .filter(
                    (row) => row.merchant_correction_id === saved.correctionId,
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

    // The user changes the canonical merchant after the first merge, then the new account disappears
    const replacement = await replace("Later Coffee");
    await inTransaction(async (sql) => {
        await lockOwner(sql, owner);
        const suggestion = await writeBillMatchingInTransaction(sql, owner, {
            action: "suggest",
            transactionIds: [
                identity,
                { ...identity, accountId: second, transactionId: merged },
            ],
        });
        assert.ok(suggestion);
        await sql`update stash.redbark_transaction set deleted_at=now() where id=${merged}`;
        const [restored] =
            await sql`select stash.promote_redbark_transaction(${owner},${connection},${merged},${seed}) as promoted`;
        assert.equal(restored.promoted, true);
    });
    assert.equal(
        (await previewMerchantCorrection(owner, identity)).activeCorrection?.id,
        replacement.correctionId,
    );
    await undoMerchantCorrection(owner, replacement.correctionId);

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
});

test("a retired pay account cannot hide a surviving receipt or redirect an incompatible assignment", async (context) => {
    await seedOwners(context);
    await inTransaction(async (sql) => {
        const [link] =
            await sql`insert into stash.user_redbark ("user",remote_id) values (${owner},'pay') returning id`;
        const [oldAccount, liveAccount] =
            await sql`insert into stash.redbark_account ("user",user_redbark_id,remote_id,currency)
            values (${owner},${link.id},'old','AUD'),(${owner},${link.id},'live','AUD') returning id`;
        const old = await addTransaction(
            sql,
            link.id,
            oldAccount.id,
            "pay",
            "Salary",
        );
        const live = await addTransaction(
            sql,
            link.id,
            liveAccount.id,
            "pay",
            "Salary",
        );
        await sql`update stash.redbark_transaction set payload=jsonb_set(payload,'{amount,amount}','20000')`;
        await sql`select stash.merge_redbark_transaction(${owner},${link.id},${live},${old})`;

        // The assignment is valid on the original account only
        const [employer] =
            await sql`insert into stash.employer ("user",legal_name) values (${owner},'Company') returning id`;
        const [job] =
            await sql`insert into stash.employment ("user",type,status,start_date,employer,pay_frequency,linked_pay_account)
            values (${owner},'full','employed','2025-01-01',${employer.id},'m',${oldAccount.id}) returning id`;
        await sql`insert into stash.income_assignment ("user",provider,connection_id,account_id,transaction_id,target_type,target_id)
            values (${owner},'bank',${link.id},${oldAccount.id},${old},'employment',${job.id})`;
        await sql`update stash.redbark_transaction set deleted_at=now() where id=${old}`;
        const [restored] =
            await sql`select stash.promote_redbark_transaction(${owner},${link.id},${old},${live}) as promoted`;
        assert.equal(restored.promoted, true);
        const visible =
            await sql`select id from stash.redbark_transaction where deleted_at is null`;
        assert.deepEqual(
            visible.map((row) => row.id),
            [live],
        );
        const [assignment] =
            await sql`select transaction_id,account_id from stash.income_assignment`;
        assert.deepEqual(assignment, {
            transaction_id: old,
            account_id: oldAccount.id,
        });
    });
});

test("the rules worker drains remaining correction pages before catalogue matching", async (context) => {
    await seedOwners(context);
    const identity = await inTransaction(async (sql) => {
        const [link] =
            await sql`insert into stash.user_redbark ("user",remote_id) values (${owner},'backlog') returning id`;
        const [account] =
            await sql`insert into stash.redbark_account ("user",user_redbark_id,remote_id)
            values (${owner},${link.id},'account') returning id`;
        const seed = await addTransaction(
            sql,
            link.id,
            account.id,
            "first",
            "Copperleaf Coffee",
        );
        await sql`insert into stash.redbark_transaction (user_redbark_id,account_id,remote_id,payload,observed_at,changed_at)
            select user_redbark_id,account_id,'backlog-'||n,payload,now(),now()
            from stash.redbark_transaction cross join generate_series(1,405) n where id=${seed}`;

        return {
            connectionId: link.id,
            accountId: account.id,
            transactionId: seed,
        };
    });
    const saved = await saveMerchantCorrection(owner, {
        ...identity,
        requestId: randomUUID(),
        merchant: { name: "Copperleaf Coffee" },
        applyToSimilar: true,
    });
    assert.equal(saved.similarCount, 200);

    // A partially completed page must never let the catalogue identify the remaining candidates
    await inTransaction(async (sql) => {
        const command = { action: "match_rules", limit: 200 } as const;
        assert.deepEqual(await merchantInTransaction(sql, owner, command), {
            processed: 200,
            matched: 200,
            ambiguous: 0,
            remaining: true,
        });
        const [remaining] =
            await sql`select count(*)::int as total from stash.redbark_transaction
            where merchant_correction_id is null and merchant_rule_version is null`;
        assert.equal(remaining.total, 5);
        const final = await merchantInTransaction(sql, owner, command);
        assert.partialDeepStrictEqual(final, {
            processed: 5,
            remaining: false,
        });
        const [finished] =
            await sql`select count(*)::int as total from stash.redbark_transaction
            where merchant_correction_id=${saved.correctionId}`;
        assert.equal(finished.total, 406);
    });
});

test("public fallback preserves historical Pro assignments and uses public data for new matches", async (context) => {
    await seedOwners(context);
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

        // A deliberately retained Pro match can still refresh its external artwork
        const [historical] =
            await sql`update stash.merchant set identity=identity || '{"domain":"coffee.example"}'::jsonb
                where lookup_key=${`hosted:${stableId}`} returning id`;
        await sql`insert into stash.merchant_enrichment_job (merchant_id,stage,state,available_at)
                values (${historical.id},'logo','pending',now()) on conflict (merchant_id)
                do update set stage='logo',state='pending',available_at=now()`;
        const logo = await claimMerchant(sql, randomUUID(), {
            action: "claim",
            only_logos: true,
            skip_logos: false,
            only_named: false,
        });
        assert.equal(logo?.id, historical.id);

        return {
            connectionId: connection,
            accountId: account,
            transactionId: previous,
        };
    });
    const { transaction } = await previewMerchantCorrection(owner, original);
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
