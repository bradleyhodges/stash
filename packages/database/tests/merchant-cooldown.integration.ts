import assert from "node:assert/strict";
import postgres from "postgres";
import { applyMerchantRules } from "../merchants/rules";
import { merchantCommandSchema } from "../merchants/schemas";
import { merchantInTransaction } from "../merchants/write";
import type { Transaction } from "../transaction";

/** Requires an empty local migrated database; all fixtures roll back. */
async function main() {
    const url = process.env.MERCHANT_TEST_DATABASE_URL;
    if (
        !url ||
        !["localhost", "127.0.0.1"].includes(new URL(url).hostname) ||
        new URL(url).pathname !== "/merchant_rules_test"
    )
        throw new Error(
            "MERCHANT_TEST_DATABASE_URL must name local merchant_rules_test",
        );
    const db = postgres(url, {
        max: 1,
        onnotice: () => {},
        types: {
            dateText: {
                to: 1082,
                from: [1082, 1114, 1184],
                serialize: (value: unknown) => String(value),
                parse: (value: string) => value,
            },
        },
    });
    const rollback = Symbol("rollback");
    try {
        await db.begin(async (sql) => {
            assert.equal(
                Number(
                    (await sql`select count(*) as n from public."User"`)[0].n,
                ),
                0,
            );
            await sql`insert into public."User"(id,email,username) values('quota-test','quota@example.invalid','quota-test')`;
            const [{ id: connection }] =
                await sql`insert into public.user_redbark("user",remote_id) values('quota-test','quota-connection') returning id`;
            const [{ id: account }] =
                await sql`insert into public.redbark_account("user",user_redbark_id,remote_id) values('quota-test',${connection},'quota-account') returning id`;
            for (let i = 0; i < 4; i++) {
                const name = `Quota fixture merchant ${i}`;
                await sql`insert into public.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at) values(${connection},${account},${`quota-${i}`},${sql.json({ description: name, merchant_name: name, amount: { amount: -100, currency: "AUD" } })},now(),now())`;
            }
            await applyMerchantRules(sql as Transaction, 100);
            const owner = "a3557f60-d851-4928-94b8-50f206dbaac3";
            const call = (action: string, data: Record<string, unknown> = {}) =>
                merchantInTransaction(
                    sql as Transaction,
                    owner,
                    merchantCommandSchema.parse({ action, ...data }),
                );
            const blocked = (await call("claim")) as { id: string };
            const inFlight = (await call("claim")) as { id: string };
            assert.ok(blocked && inFlight);
            await call("defer", {
                id: blocked.id,
                code: "provider_insufficient_quota",
            });

            // A second worker may already hold a lease when the quota failure arrives.
            await assert.rejects(
                call("reserve", { id: inFlight.id, provider: "openai" }),
                /provider_insufficient_quota/,
            );
            assert.equal(
                (await sql`select used from public.merchant_provider_usage`)
                    .length,
                0,
            );
            await call("defer", {
                id: inFlight.id,
                code: "merchant_rules_pending",
            });
            assert.equal(
                await call("claim"),
                null,
                "new merchants must respect the shared cooldown",
            );
            const cooldowns = (await call("cooldowns")) as {
                stage: string;
                retryAt: string;
            }[];
            assert.equal(cooldowns.length, 1);
            assert.equal(cooldowns[0].stage, "identify");
            assert.ok(Date.parse(cooldowns[0].retryAt) > Date.now());
            assert.equal(
                (
                    await sql`select attempts from public.merchant_enrichment_job where merchant_id=${blocked.id}`
                )[0].attempts,
                0,
            );

            const [logo] =
                await sql`select merchant_id from public.merchant_enrichment_job where merchant_id not in (${blocked.id},${inFlight.id}) limit 1`;
            await sql`update public.merchant set identity='{"brand":"Fixture","domain":"example.com","source":"openai"}'::jsonb where id=${logo.merchant_id}`;
            await sql`update public.merchant_enrichment_job set stage='logo' where merchant_id=${logo.merchant_id}`;
            assert.equal(
                ((await call("claim")) as { id: string }).id,
                logo.merchant_id,
                "logo work remains available",
            );
            await call("complete", {
                id: logo.merchant_id,
                code: "logo_not_found",
            });

            const [fallback] =
                await sql`select merchant_id from public.merchant_enrichment_job where merchant_id not in (${blocked.id},${inFlight.id},${logo.merchant_id}) limit 1`;
            await sql`update public.merchant set country_code='AU' where id=${fallback.merchant_id}`;
            await sql`update public.merchant_enrichment_job set stage='fallback' where merchant_id=${fallback.merchant_id}`;
            assert.equal(
                ((await call("claim")) as { id: string }).id,
                fallback.merchant_id,
            );
            assert.equal(
                await call("reserve", {
                    id: fallback.merchant_id,
                    provider: "brandfetch_transaction",
                }),
                true,
            );
            await call("negative", {
                id: fallback.merchant_id,
                code: "low_confidence",
            });

            await sql`update public.merchant_enrichment_job set available_at=now()-interval '1 second' where merchant_id=${blocked.id}`;
            assert.deepEqual(await call("cooldowns"), []);
            const resumed = (await call("claim")) as { id: string };
            assert.ok(resumed);
            assert.equal(
                await call("reserve", { id: resumed.id, provider: "openai" }),
                true,
            );
            assert.equal(
                (
                    await sql`select used from public.merchant_provider_usage where provider='openai'`
                )[0].used,
                1,
            );
            console.log(
                "Shared quota cooldown, overlapping leases, independent providers and automatic expiry passed.",
            );
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await db.end();
    }
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
