import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { test } from "node:test";
import { rules as bundledRules } from "@repo/txn-merchant";
import { icons as bundledIcons } from "@repo/txn-merchant/icons";
import {
    readActiveMerchantCatalogue,
    searchLocalMerchantCatalogue,
    synchronizeMerchantCatalogue,
} from "../merchants/catalogue";
import {
    type CatalogueManifest,
    verifyCatalogueManifest,
} from "../merchants/catalogue-contracts";
import {
    deliverMerchantContribution,
    enqueueMerchantContribution,
    readMerchantContributionStatus,
    withdrawMerchantContribution,
} from "../merchants/contributions";
import { inTransaction } from "../transaction";
import { prepareMerchantDatabase } from "./merchant-fixture";

const keys = generateKeyPairSync("ed25519");
const verifier = {
    test: keys.publicKey
        .export({ type: "spki", format: "der" })
        .toString("base64url"),
};
const merchantId = "merchant_birch_demo";
const ruleId = "birch-demo";
const identity = { brand: "Birch Demo" };
const firstChunk = {
    merchants: [
        { id: merchantId, name: identity.brand, kind: "business" },
        ...bundledRules.map(({ id, identity }) => ({
            id: `merchant_seed_${id}`,
            name: identity.entity ?? identity.brand,
            kind: "business",
            domain: identity.domain ?? undefined,
        })),
    ],
    rules: bundledRules.map(({ id, ...rule }) => ({
        id,
        merchantId: `merchant_seed_${id}`,
        rule,
    })),
};
const secondChunk = {
    merchants: [],
    rules: [
        {
            id: ruleId,
            merchantId,
            rule: {
                priority: 100,
                match: { description: { eq: "BIRCH DEMO" } },
                identity,
            },
        },
    ],
};

/** Serializes a fixture exactly as the hosted signer does. */
const encodeManifest = (manifest: CatalogueManifest) => {
    const body = Buffer.from(JSON.stringify(manifest));
    return {
        keyId: "test",
        payload: body.toString("base64url"),
        signature: sign(null, body, keys.privateKey).toString("base64url"),
    };
};

test("validates Ed25519 signatures, channel separation, and duplicate artifacts", () => {
    const artifact = {
        kind: "catalogue" as const,
        sha256: "1".repeat(64),
        bytes: 99,
    };
    const manifest: CatalogueManifest = {
        schemaVersion: 1,
        channel: "public",
        sequence: 1,
        matchingVersion: "matching",
        metadataVersion: "metadata",
        artifacts: [artifact],
    };
    const signed = encodeManifest(manifest);
    assert.equal(
        verifyCatalogueManifest(signed, "public", verifier).manifest.sequence,
        1,
    );
    assert.throws(
        () => verifyCatalogueManifest(signed, "pro", verifier),
        /invalid merchant catalogue manifest/i,
    );
    assert.throws(
        () =>
            verifyCatalogueManifest(
                {
                    ...signed,
                    payload: Buffer.from("tampered").toString("base64url"),
                },
                "public",
                verifier,
            ),
        /signature/i,
    );
    assert.throws(
        () =>
            verifyCatalogueManifest(
                encodeManifest({
                    ...manifest,
                    artifacts: [artifact, artifact],
                }),
                "public",
                verifier,
            ),
        /manifest/i,
    );
});

test("accepts a signed manifest carrying all 512 permitted artifact references", () => {
    const artifacts = Array.from({ length: 512 }, (_, index) => ({
        kind: "catalogue" as const,
        sha256: createHash("sha256").update(String(index)).digest("hex"),
        bytes: 256 * 1024,
    }));
    const signed = encodeManifest({
        schemaVersion: 1,
        channel: "pro",
        sequence: 1,
        matchingVersion: "a".repeat(128),
        metadataVersion: "b".repeat(128),
        artifacts,
    });

    assert.ok(signed.payload.length > 65_536);
    assert.ok(Buffer.byteLength(JSON.stringify(signed)) < 96 * 1024);
    assert.equal(
        verifyCatalogueManifest(signed, "pro", verifier).manifest.artifacts
            .length,
        512,
    );
});

test("activates complete signed catalogues and retries explicitly consented contributions", async (context) => {
    await prepareMerchantDatabase(context);
    process.env.STASH_MERCHANT_CATALOGUE_ENABLED = "true";

    await catalogueLifecycle();
    await deliveryLifecycle();
});

/** Exercises cross-artifact links, conditional fetch, a corrupt update, and Pro fallback. */
const catalogueLifecycle = async (): Promise<void> => {
    const chunks = new Map(
        [firstChunk, secondChunk].map((chunk) => {
            const text = JSON.stringify(chunk);
            return [createHash("sha256").update(text).digest("hex"), text];
        }),
    );
    const artifacts = Array.from(chunks, ([sha256, text]) => ({
        kind: "catalogue" as const,
        sha256,
        bytes: Buffer.byteLength(text),
    }));
    let sequence = 1;
    let status = 200;
    let corrupt = false;
    let observedTag: string | null = null;
    const signal = new AbortController().signal;
    const transport = (channel: "pro" | "public") => ({
        channel,
        manifest: async (etag: string | null) => {
            observedTag = etag;
            const headers = {
                etag: `"seq-${sequence}"`,
                "stash-catalogue-access-until": new Date(
                    Date.now() + 3_600_000,
                ).toISOString(),
            };
            if (status !== 200) return new Response(null, { status, headers });

            const list = corrupt
                ? [
                      ...artifacts,
                      {
                          kind: "catalogue" as const,
                          sha256: "f".repeat(64),
                          bytes: 3,
                      },
                  ]
                : artifacts;
            return Response.json(
                encodeManifest({
                    schemaVersion: 1,
                    channel,
                    sequence,
                    artifacts: list,
                    matchingVersion: "matching",
                    metadataVersion: `metadata-${sequence}`,
                }),
                { headers },
            );
        },
        artifact: async (sha256: string) =>
            new Response(chunks.get(sha256) ?? "bad"),
    });

    assert.equal(
        await synchronizeMerchantCatalogue(
            transport("public"),
            verifier,
            signal,
        ),
        "updated",
    );
    assert.equal(
        (await searchLocalMerchantCatalogue({ query: "birch" }))[0]?.id,
        merchantId,
    );
    let active = await inTransaction(readActiveMerchantCatalogue);
    assert.equal(
        active?.match({ description: "BIRCH DEMO" }).status,
        "matched",
    );

    assert.equal(
        active?.icons["amazon-au"]?.sha512,
        bundledIcons["amazon-au"]?.sha512,
    );

    status = 304;
    assert.equal(
        await synchronizeMerchantCatalogue(
            transport("public"),
            verifier,
            signal,
        ),
        "current",
    );
    assert.equal(observedTag, '"seq-1"');

    status = 200;
    sequence = 2;
    corrupt = true;
    await assert.rejects(
        synchronizeMerchantCatalogue(transport("public"), verifier, signal),
        /integrity/,
    );
    assert.equal(
        (await inTransaction(readActiveMerchantCatalogue))?.metadataVersion,
        "metadata-1",
    );

    corrupt = false;
    assert.equal(
        await synchronizeMerchantCatalogue(transport("pro"), verifier, signal),
        "updated",
    );
    active = await inTransaction(readActiveMerchantCatalogue);
    assert.equal(active?.channel, "pro");
    // Cancellation after the response must preserve the current lease
    const cancelled = new AbortController();
    await assert.rejects(
        synchronizeMerchantCatalogue(
            {
                ...transport("pro"),
                manifest: async () => {
                    cancelled.abort();

                    return new Response(null, { status: 403 });
                },
            },
            verifier,
            cancelled.signal,
        ),
        { name: "AbortError" },
    );
    assert.equal(
        (await inTransaction(readActiveMerchantCatalogue))?.channel,
        "pro",
    );

    // Simulate an older conditional response arriving after its successor has processed a denial
    const startRun = async (): Promise<string> =>
        inTransaction(async (sql) => {
            await sql`insert into stash.job_schedule (id,schedule,timezone,next_run_at)
            values ('merchant-catalogue','0 0 * * *','UTC',now()) on conflict do nothing`;
            const [run] =
                await sql`insert into stash.job_run (job_id,concurrency_group,trigger,status,lease_token)
            values ('merchant-catalogue','merchant-catalogue','manual','running',gen_random_uuid())
            returning id,lease_token`;
            await sql`insert into stash.job_lease (concurrency_group,run_id,owner,token,expires_at)
            values ('merchant-catalogue',${run.id},gen_random_uuid(),${run.lease_token},now()+interval '1 minute')`;

            return run.id;
        });
    const stale = await startRun();
    status = 304;
    await assert.rejects(
        synchronizeMerchantCatalogue(
            {
                ...transport("pro"),
                manifest: async (etag) => {
                    const renewal = await transport("pro").manifest(etag);
                    await inTransaction(async (sql) => {
                        await sql`delete from stash.job_lease where run_id=${stale}`;
                        await sql`update stash.job_run set status='interrupted',finished_at=now() where id=${stale}`;
                    });
                    const successor = await startRun();
                    status = 403;
                    assert.equal(
                        await synchronizeMerchantCatalogue(
                            transport("pro"),
                            verifier,
                            signal,
                            successor,
                        ),
                        "ineligible",
                    );

                    return renewal;
                },
            },
            verifier,
            signal,
            stale,
        ),
        /catalogue lease lost/,
    );
    assert.equal(
        (await inTransaction(readActiveMerchantCatalogue))?.channel,
        "public",
    );
};

/** Exercises encrypted queue state, minimal free requests, retry replay, and receipt withdrawal. */
const deliveryLifecycle = async (): Promise<void> => {
    const idempotencyKey = randomUUID();
    const ownerId = "merchant-community-owner";
    const signal = new AbortController().signal;
    const outbound = {
        amountMinor: "-302",
        currency: "AUD",
        description: "BIRCH DEMO",
        merchantName: "Birch Demo",
    };

    await inTransaction(async (sql) => {
        await sql`insert into stash."user"(id,email,username) values (${ownerId},'community@example.invalid','community-fixture')`;
        const [merchant] = await sql<
            { id: string }[]
        >`insert into stash.merchant(lookup_key,descriptor)
            values ('community-test-merchant','BIRCH DEMO') returning id`;
        assert.ok(merchant);

        await enqueueMerchantContribution(sql, {
            ownerId,
            localMerchantId: merchant.id,
            report: {
                idempotencyKey,
                consentVersion: 1,
                target: { id: merchantId },
                example: outbound,
            },
        });
        const [queued] = await sql<
            { report_ciphertext: string }[]
        >`select report_ciphertext from stash.merchant_contribution_outbox where id = ${idempotencyKey}`;
        assert.ok(queued?.report_ciphertext.startsWith("v2."));
        assert.ok(!queued?.report_ciphertext.includes(outbound.description));
    });
    assert.equal(
        await readMerchantContributionStatus("different-owner", idempotencyKey),
        null,
    );

    // The final network retry must survive a quota refusal until the server's reset time
    await inTransaction(async (sql) => {
        await sql`update stash.merchant_contribution_outbox set attempts = 15 where id = ${idempotencyKey}`;
    });
    assert.equal(
        await deliverMerchantContribution(
            async () =>
                new Response(null, {
                    status: 429,
                    headers: { "retry-after": "3600" },
                }),
            signal,
        ),
        "deferred",
    );
    await inTransaction(async (sql) => {
        const [queued] = await sql`select state, attempts, error_code,
            available_at > now() + interval '59 minutes' and report_ciphertext is not null as retained
            from stash.merchant_contribution_outbox where id = ${idempotencyKey}`;
        assert.equal(queued?.state, "queued");
        assert.equal(queued?.attempts, 15);
        assert.equal(queued?.error_code, "rate_limited");
        assert.equal(queued?.retained, true);
        await sql`update stash.merchant_contribution_outbox set attempts = 0, available_at = now() where id = ${idempotencyKey}`;
    });

    let attempts = 0;
    const fetcher: typeof fetch = async (url, init) => {
        assert.equal(new URL(String(url)).pathname, "/v1/contributions");
        const headers = new Headers(init?.headers);
        assert.ok(!headers.has("authorization"));
        assert.ok(!headers.has("x-stash-fingerprint"));
        assert.equal(
            headers.get("X-Stash-Merchant-Pass"),
            attempts === 0 ? null : "a".repeat(128),
        );
        assert.ok(init?.body instanceof FormData);
        const report = JSON.parse(String(init.body.get("report")));
        assert.deepEqual(report, {
            idempotencyKey,
            consentVersion: 1,
            example: outbound,
            target: { id: merchantId },
        });
        attempts += 1;
        if (attempts === 1) return new Response(null, { status: 503 });

        return Response.json({
            merchantId,
            receipt: "receipt-for-test-contribution",
            logoBase64: "aGVsbG8=",
        });
    };
    assert.equal(
        await deliverMerchantContribution(fetcher, signal),
        "deferred",
    );
    await inTransaction(async (sql) => {
        await sql`update stash.merchant_contribution_outbox set available_at = now() where id = ${idempotencyKey}`;
    });
    assert.equal(
        await deliverMerchantContribution(fetcher, signal, async () =>
            "a".repeat(128),
        ),
        "delivered",
    );
    assert.equal(
        (await readMerchantContributionStatus(ownerId, idempotencyKey))?.state,
        "sent",
    );
    assert.equal(
        (await readMerchantContributionStatus(ownerId, idempotencyKey))
            ?.canWithdraw,
        true,
    );
    assert.equal(
        await withdrawMerchantContribution(ownerId, idempotencyKey),
        true,
    );
    assert.equal(
        await deliverMerchantContribution(async (url, init) => {
            assert.equal(new URL(String(url)).pathname, "/v1/withdrawals");
            assert.deepEqual(JSON.parse(String(init?.body)), {
                receipt: "receipt-for-test-contribution",
            });

            return Response.json({ withdrawn: true });
        }, signal),
        "delivered",
    );
    assert.equal(
        (await readMerchantContributionStatus(ownerId, idempotencyKey))?.state,
        "withdrawn",
    );
};
