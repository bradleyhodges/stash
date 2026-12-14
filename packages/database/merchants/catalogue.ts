import "server-only";

import { createHash } from "node:crypto";
import { rules as bundledRules, createMatcher } from "@repo/txn-merchant";
import {
    icons as bundledIcons,
    type CatalogueIcon,
} from "@repo/txn-merchant/icons";
import { inTransaction, type Transaction } from "../transaction";
import {
    type CatalogueChannel,
    type CatalogueManifest,
    type CatalogueMerchant,
    type CatalogueRule,
    catalogueArtifactSchema,
    catalogueLogoArtifactSchema,
    isCatalogueJpeg,
    verifyCatalogueManifest,
} from "./catalogue-contracts";
import type { MerchantSearchResult } from "./community-contracts";
import { readMerchantBytes } from "./community-transport";
import { refreshCatalogueMerchants } from "./rule-merchants";
import type { MerchantCatalogue } from "./rules";

const BUNDLED_IDENTITIES = new Map(
    bundledRules.map(({ id, identity }) => [id, identity]),
);

type CatalogueTransport = {
    channel: CatalogueChannel;
    manifest: (etag: string | null, signal: AbortSignal) => Promise<Response>;
    artifact: (sha256: string, signal: AbortSignal) => Promise<Response>;
};

type Snapshot = {
    channel: CatalogueChannel;
    sequence: string;
    matching_version: string;
    metadata_version: string;
    manifest_sha256: string;
    etag: string | null;
};

type Logo = { bytes: Buffer; sha512: string };
type ReleaseData = {
    merchants: CatalogueMerchant[];
    rules: CatalogueRule[];
    logos: Map<string, Logo>;
};

let compiled: { digest: string; value: MerchantCatalogue } | undefined;

type LocalCatalogueSearchResult = MerchantSearchResult & {
    localOnly?: true;
    description?: string;
    helpUrl?: string;
    location?: CatalogueMerchant["location"];
};

/** Loads the active release within the consumer's database transaction. */
export const readActiveMerchantCatalogue = async (
    sql: Transaction,
): Promise<MerchantCatalogue | null> => {
    if (process.env.STASH_MERCHANT_CATALOGUE_ENABLED !== "true") return null;

    // Pick Pro only while the locally persisted access lease permits new matching
    const [active] = await sql<
        Snapshot[]
    >`select channel,sequence::text,matching_version,metadata_version,manifest_sha256,etag
        from stash.merchant_catalogue_snapshot where channel = 'public' or access_until > now()
        order by channel = 'pro' desc limit 1`;
    if (!active) return null;
    if (compiled?.digest === active.manifest_sha256) return compiled.value;

    // Read the release and its logo set together, pinned to the selected digest
    const [release] = await sql<
        {
            merchants: CatalogueMerchant[];
            rules: CatalogueRule[];
            logos: { sha256: string; sha512: string; base64: string }[];
        }[]
    >`select s.merchants,s.rules,coalesce((select jsonb_agg(jsonb_build_object(
            'sha256', l.sha256, 'sha512', l.sha512, 'base64', encode(l.content, 'base64')))
        from stash.merchant_catalogue_logo_reference r join stash.merchant_catalogue_logo l using (sha256)
        where r.channel = s.channel), '[]'::jsonb) as logos
        from stash.merchant_catalogue_snapshot s where s.channel = ${active.channel} and s.manifest_sha256 = ${active.manifest_sha256}`;

    // Re-read if a concurrent activation replaced the selected snapshot between queries
    if (!release) return readActiveMerchantCatalogue(sql);

    const byId = new Map(
        release.merchants.map((merchant) => [merchant.id, merchant]),
    );
    const assets = new Map(
        release.logos.map((logo) => [
            logo.sha256,
            {
                filename: `${logo.sha256}.jpg`,
                content_type: "image/jpeg",
                sha512: logo.sha512,
                base64: logo.base64.replace(/\n/g, ""),
            } satisfies CatalogueIcon,
        ]),
    );
    const icons: Record<string, CatalogueIcon> = {};
    const hostedMerchants: NonNullable<MerchantCatalogue["hostedMerchants"]> =
        Object.fromEntries(
            release.rules.map(({ id, merchantId }) => {
                const merchant = byId.get(merchantId);
                if (!merchant)
                    throw new Error("Catalogue rule has an unknown merchant");

                // Carry forward bundled artwork while the release still describes the same business
                const bundled = BUNDLED_IDENTITIES.get(id);
                const sameBusiness =
                    bundled &&
                    merchant.name === (bundled.entity ?? bundled.brand) &&
                    (merchant.domain ?? null) === (bundled.domain ?? null);
                const asset = merchant.logoSha256
                    ? assets.get(merchant.logoSha256)
                    : undefined;
                const icon =
                    asset ?? (sameBusiness ? bundledIcons[id] : undefined);
                if (icon) icons[id] = icon;

                return [
                    id,
                    {
                        id: merchant.id,
                        name: merchant.name,
                        brandName: merchant.brandName ?? null,
                        domain: merchant.domain ?? null,
                        description: merchant.description ?? null,
                        helpUrl: merchant.helpUrl ?? null,
                        locality: merchant.locality ?? null,
                        location: merchant.location
                            ? {
                                  latitude: merchant.location.lat,
                                  longitude: merchant.location.lng,
                                  label: merchant.locality ?? null,
                              }
                            : null,
                    },
                ];
            }),
        );

    const value: MerchantCatalogue = {
        version: active.matching_version,
        channel: active.channel,
        metadataVersion: active.metadata_version,
        match: createMatcher(
            release.rules.map(({ id, rule }) => ({ id, ...rule })),
        ),
        icons,
        hostedMerchants,
    };
    compiled = { digest: active.manifest_sha256, value };

    return value;
};

/** Finds user-selectable identities from the active snapshot and the bundled fallback. */
export const searchLocalMerchantCatalogue = async (
    input: { query: string } | { id: string },
    limit = 20,
): Promise<LocalCatalogueSearchResult[]> => {
    const maximum = Math.min(20, Math.max(1, limit));
    const text = "id" in input ? input.id : input.query.trim().toLowerCase();
    if (!text) return [];

    const active =
        process.env.STASH_MERCHANT_CATALOGUE_ENABLED === "true"
            ? await inTransaction(async (sql) => {
                  const rows = await sql<
                      { merchant: CatalogueMerchant }[]
                  >`with snapshot as (
            select merchants from stash.merchant_catalogue_snapshot where channel = 'public' or access_until > now()
            order by channel = 'pro' desc limit 1
        ) select entry.value as merchant from snapshot, lateral jsonb_array_elements(snapshot.merchants) as entry
        where ${"id" in input} and entry.value ->> 'id' = ${text} or not ${"id" in input}
            and strpos(lower(concat_ws(' ', entry.value ->> 'name', entry.value ->> 'brandName',
                entry.value ->> 'locality', entry.value ->> 'domain', entry.value ->> 'aliases')), ${text}) > 0
        order by lower(entry.value ->> 'name') = ${text} desc, entry.value ->> 'name', entry.value ->> 'id' limit ${maximum}`;

                  return rows.map(({ merchant }) => toSearchSummary(merchant));
              })
            : [];
    if (active.length) return active;

    return bundledRules
        .flatMap(({ id, identity }) => {
            const name = identity.entity ?? identity.brand;
            const matches =
                "id" in input
                    ? id === text
                    : `${name} ${identity.brand} ${identity.domain ?? ""}`
                          .toLowerCase()
                          .includes(text);
            if (!matches) return [];

            return [
                {
                    ...toSearchSummary({
                        id,
                        name,
                        kind: "business",
                        domain: identity.domain ?? undefined,
                        locality: identity.location ?? undefined,
                    }),
                    localOnly: true as const,
                },
            ];
        })
        .slice(0, maximum);
};

/** Fence every eligibility write against scheduler turnover after waiting for the catalogue lock. */
const lockCatalogueChange = async (
    sql: Transaction,
    signal?: AbortSignal,
    runId?: string,
): Promise<void> => {
    await sql`select pg_advisory_xact_lock(782341, 32)`;
    signal?.throwIfAborted();
    if (!runId) return;

    // Keep the lease until commit so a successor cannot revoke access between validation and renewal
    const [lease] = await sql`select l.run_id from stash.job_lease l
        join stash.job_run r on r.id=l.run_id and r.lease_token=l.token
        where l.run_id=${runId} and l.concurrency_group='merchant-catalogue'
            and r.job_id='merchant-catalogue' and r.status='running'
            and r.cancel_requested_at is null and l.expires_at>clock_timestamp()
        for share of l,r`;
    if (!lease) throw new Error("Merchant catalogue lease lost");
    signal?.throwIfAborted();
};

/** Downloads and atomically activates a signed release, retaining the previous data on failure. */
export const synchronizeMerchantCatalogue = async (
    transport: CatalogueTransport,
    keys: Readonly<Record<string, string>>,
    signal: AbortSignal,
    runId?: string,
): Promise<"current" | "updated" | "ineligible"> => {
    signal.throwIfAborted();
    const previous = await inTransaction(async (sql) => {
        const [row] = await sql<
            Snapshot[]
        >`select channel,sequence::text,matching_version,metadata_version,manifest_sha256,etag
            from stash.merchant_catalogue_snapshot where channel = ${transport.channel}`;
        return row;
    });

    // An explicit denial drops the Pro lease, while interrupted requests preserve it
    const response = await transport.manifest(previous?.etag ?? null, signal);
    signal.throwIfAborted();
    if (transport.channel === "pro" && [401, 403].includes(response.status)) {
        await response.body?.cancel();
        await suspendMerchantProCatalogue(signal, runId);
        return "ineligible";
    }

    const renewal =
        transport.channel === "pro" ? catalogueAccessUntil(response) : null;
    if (response.status === 304 && previous) {
        await renewCatalogueAccess(previous, renewal, signal, runId);
        return "current";
    }

    if (response.status !== 200) {
        await response.body?.cancel();
        throw new Error("Merchant catalogue manifest is unavailable");
    }

    const document: unknown = JSON.parse(
        (await readMerchantBytes(response, 96 * 1024)).toString("utf8"),
    );
    const { manifest, digest } = verifyCatalogueManifest(
        document,
        transport.channel,
        keys,
    );

    // Persist only monotonic manifests and stage content independently of the active channel
    if (previous && manifest.sequence < Number(previous.sequence))
        throw new Error("Stale merchant catalogue manifest");
    if (previous && manifest.sequence === Number(previous.sequence)) {
        if (previous.manifest_sha256 !== digest)
            throw new Error("Merchant catalogue sequence was reused");
        await renewCatalogueAccess(previous, renewal, signal, runId);
        return "current";
    }

    const data = await downloadCatalogue(manifest, transport, signal);
    if (!previous) {
        // Keep the offline rules active until the first hosted release carries the bundled baseline
        const published = new Set(data.rules.map(({ id }) => id));
        if (bundledRules.some(({ id }) => !published.has(id)))
            throw new Error(
                "The first merchant catalogue is missing rules from the bundled baseline",
            );
    }

    const etag = response.headers.get("etag")?.slice(0, 256) ?? null;
    return (await activateCatalogue(
        manifest,
        digest,
        etag,
        renewal,
        data,
        signal,
        runId,
    ))
        ? "updated"
        : "current";
};

/** Revokes eligibility for future Pro matching while retaining historical merchant artwork. */
export const suspendMerchantProCatalogue = async (
    signal?: AbortSignal,
    runId?: string,
): Promise<void> =>
    inTransaction(async (sql) => {
        await lockCatalogueChange(sql, signal, runId);
        await sql`update stash.merchant_catalogue_snapshot set access_until = null where channel = 'pro' and access_until is not null`;
        signal?.throwIfAborted();
    });

/** Queues the first stale Pro sync after activation using the existing durable scheduler. */
export const enqueueMerchantCatalogueSync = async (): Promise<void> =>
    inTransaction(async (sql) => {
        // Respect an administrator-disabled job and the scheduler's pending-run uniqueness constraint
        await sql`insert into stash.job_run (job_id, concurrency_group, trigger)
        select id, id, 'manual' from stash.job_schedule where id = 'merchant-catalogue' and enabled
            and not exists (select 1 from stash.merchant_catalogue_snapshot
                where channel = 'pro' and access_until > now() + interval '24 hours')
            and not exists (select 1 from stash.job_run
                where job_id = 'merchant-catalogue' and status in ('queued', 'running'))
        on conflict do nothing`;
    });

/** Applies current display metadata to merchants already used by local transactions. */
export const refreshActiveCatalogueMetadata = async (): Promise<void> =>
    inTransaction(async (sql) => {
        const catalogue = await readActiveMerchantCatalogue(sql);
        if (!catalogue?.channel) return;

        // A job can fail after activation and safely resume this metadata pass on its next run
        const [row] = await sql<
            { rules: CatalogueRule[] }[]
        >`select rules from stash.merchant_catalogue_snapshot
        where channel = ${catalogue.channel} and matching_version = ${catalogue.version}
            and metadata_version = ${catalogue.metadataVersion ?? ""}`;
        if (!row) return;

        await refreshCatalogueMerchants(
            sql,
            row.rules.map(({ id, rule }) => ({ id, ...rule })),
            catalogue,
        );
    });

/** Renews the cached release only if another worker has not replaced it. */
const renewCatalogueAccess = async (
    snapshot: Snapshot,
    accessUntil: string | null,
    signal: AbortSignal,
    runId?: string,
): Promise<void> => {
    if (snapshot.channel !== "pro" || !accessUntil) return;

    await inTransaction(async (sql) => {
        await lockCatalogueChange(sql, signal, runId);

        await sql`update stash.merchant_catalogue_snapshot set access_until = ${accessUntil}
            where channel = 'pro' and manifest_sha256 = ${snapshot.manifest_sha256}`;
        signal.throwIfAborted();
    });
};

/** Validates a short Pro access lease independently of the static signed file. */
const catalogueAccessUntil = (response: Response): string | null => {
    if (![200, 304].includes(response.status)) return null;

    const until = Date.parse(
        response.headers.get("stash-catalogue-access-until") ?? "",
    );
    const now = Date.now();
    if (!Number.isFinite(until) || until <= now || until > now + 73 * 3_600_000)
        throw new Error("Invalid merchant catalogue access lease");

    return new Date(until).toISOString();
};

/** Stages and verifies each artifact before checking relationships across the release. */
const downloadCatalogue = async (
    manifest: CatalogueManifest,
    transport: CatalogueTransport,
    signal: AbortSignal,
): Promise<ReleaseData> => {
    const merchants: CatalogueMerchant[] = [];
    const rules: CatalogueRule[] = [];
    const logos = new Map<string, Logo>();

    for (const artifact of manifest.artifacts) {
        signal.throwIfAborted();
        const bytes = await getCatalogueArtifact(artifact, transport, signal);
        const json: unknown = JSON.parse(bytes.toString("utf8"));

        if (artifact.kind === "catalogue") {
            const data = catalogueArtifactSchema.parse(json);
            merchants.push(...data.merchants);
            rules.push(...data.rules);
            continue;
        }

        for (const logo of catalogueLogoArtifactSchema.parse(json).logos) {
            const image = Buffer.from(logo.base64, "base64");
            if (
                logos.has(logo.sha256) ||
                hashBytes("sha256", image) !== logo.sha256 ||
                !isCatalogueJpeg(image)
            )
                throw new Error("Invalid merchant catalogue artwork");

            logos.set(logo.sha256, {
                bytes: image,
                sha512: hashBytes("sha512", image),
            });
        }
    }

    // Resolve all matching dependencies and compile before any active pointer can change
    const byMerchant = new Set(merchants.map(({ id }) => id));
    if (
        merchants.length > 20_000 ||
        rules.length > 10_000 ||
        byMerchant.size !== merchants.length ||
        new Set(rules.map(({ id }) => id)).size !== rules.length ||
        merchants.some(
            ({ brandId, logoSha256 }) =>
                (brandId && !byMerchant.has(brandId)) ||
                (logoSha256 && !logos.has(logoSha256)),
        ) ||
        rules.some(({ merchantId }) => !byMerchant.has(merchantId))
    )
        throw new Error("Invalid merchant catalogue dependencies");

    createMatcher(rules.map(({ id, rule }) => ({ id, ...rule })));
    return { merchants, rules, logos };
};

/** Reuses immutable content after verifying its digest and size on every load. */
const getCatalogueArtifact = async (
    artifact: CatalogueManifest["artifacts"][number],
    transport: CatalogueTransport,
    signal: AbortSignal,
): Promise<Buffer> => {
    const cached = await inTransaction(async (sql) => {
        const [row] = await sql<
            { content: Buffer }[]
        >`update stash.merchant_catalogue_artifact
            set last_used_at = now() where sha256 = ${artifact.sha256} returning content`;
        return row?.content;
    });
    if (
        cached?.length === artifact.bytes &&
        hashBytes("sha256", cached) === artifact.sha256
    )
        return cached;

    const response = await transport.artifact(artifact.sha256, signal);
    if (!response.ok) {
        await response.body?.cancel();
        throw new Error("Merchant catalogue artifact is unavailable");
    }

    const bytes = await readMerchantBytes(response, artifact.bytes);
    if (
        bytes.length !== artifact.bytes ||
        hashBytes("sha256", bytes) !== artifact.sha256
    )
        throw new Error("Merchant catalogue artifact integrity check failed");

    await inTransaction(async (sql) => {
        await sql`insert into stash.merchant_catalogue_artifact (sha256, content) values (${artifact.sha256}, ${bytes})
            on conflict (sha256) do update set content = excluded.content, last_used_at = now()`;
    });

    return bytes;
};

/** Installs the verified release and its logo links in one database commit. */
const activateCatalogue = async (
    manifest: CatalogueManifest,
    digest: string,
    etag: string | null,
    accessUntil: string | null,
    data: ReleaseData,
    signal: AbortSignal,
    runId?: string,
): Promise<boolean> =>
    inTransaction(async (sql) => {
        // Process transitions serially, including competing public and Pro reference updates
        await lockCatalogueChange(sql, signal, runId);

        const version = hashBytes(
            "sha256",
            Buffer.from(`${manifest.channel}\0${manifest.matchingVersion}`),
        );
        const rows = await sql`insert into stash.merchant_catalogue_snapshot
        (channel, sequence, matching_version, metadata_version, manifest_sha256, etag, access_until, merchants, rules)
        values (${manifest.channel}, ${manifest.sequence}, ${version}, ${manifest.metadataVersion},
            ${digest}, ${etag}, ${accessUntil}, ${sql.json(JSON.parse(JSON.stringify(data.merchants)))},
            ${sql.json(JSON.parse(JSON.stringify(data.rules)))})
        on conflict (channel) do update set sequence = excluded.sequence, matching_version = excluded.matching_version,
            metadata_version = excluded.metadata_version, manifest_sha256 = excluded.manifest_sha256,
            etag = excluded.etag, access_until = excluded.access_until, merchants = excluded.merchants,
            rules = excluded.rules, updated_at = now()
        where stash.merchant_catalogue_snapshot.sequence < excluded.sequence returning channel`;
        signal.throwIfAborted();
        if (!rows.length) return false;

        await sql`insert into stash.merchant_catalogue_generation (matching_version, channel)
        values (${version}, ${manifest.channel}) on conflict (matching_version) do nothing`;

        await sql`delete from stash.merchant_catalogue_artifact_reference where channel = ${manifest.channel}`;
        await sql`insert into stash.merchant_catalogue_artifact_reference (channel, sha256)
        select ${manifest.channel},unnest(${manifest.artifacts.map(({ sha256 }) => sha256)}::text[])`;
        await sql`delete from stash.merchant_catalogue_artifact a where a.last_used_at < now() - interval '30 days'
        and not exists (select 1 from stash.merchant_catalogue_artifact_reference r where r.sha256 = a.sha256)`;

        await sql`delete from stash.merchant_catalogue_logo_reference where channel = ${manifest.channel}`;
        for (const [sha256, logo] of data.logos) {
            await sql`insert into stash.merchant_catalogue_logo (sha256, sha512, content)
            values (${sha256}, ${logo.sha512}, ${logo.bytes}) on conflict (sha256) do nothing`;
        }

        await sql`insert into stash.merchant_catalogue_logo_reference (channel, sha256)
        select ${manifest.channel},unnest(${Array.from(data.logos.keys())}::text[])`;
        await sql`delete from stash.merchant_catalogue_logo l where not exists (
        select 1 from stash.merchant_catalogue_logo_reference r where r.sha256 = l.sha256
    )`;

        signal.throwIfAborted();

        return true;
    });

const hashBytes = (algorithm: "sha256" | "sha512", bytes: Buffer): string =>
    createHash(algorithm).update(bytes).digest("hex");

const toSearchSummary = (
    merchant: CatalogueMerchant,
): LocalCatalogueSearchResult => ({
    id: merchant.id,
    name: merchant.name,
    kind: merchant.kind,
    domain: merchant.domain,
    locality: merchant.locality,
    brandName: merchant.brandName,
    brandId: merchant.brandId,
    description: merchant.description,
    helpUrl: merchant.helpUrl,
    location: merchant.location,
    pending: false,
});
