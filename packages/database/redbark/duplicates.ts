import "server-only";

import type { Transaction } from "../transaction";

/**
 * Serialize Redbark reconciliation with transaction reviews and matching edits.
 *
 * @param sql - The import transaction.
 * @param sourceAccountId - The provider profile whose local owners are affected.
 */
export const lockRedbarkOwners = async (
    sql: Transaction,
    sourceAccountId: string,
): Promise<void> => {
    await sql`
        select u.id from stash."user" u
        where exists (select 1 from stash.user_redbark link
            where link."user"=u.id and link.remote_id=${sourceAccountId})
        order by u.id for update`;
};

/**
 * Consolidate identical provider transactions seen on separate connections to the same account.
 *
 * @param sql - The import transaction which holds all affected owner locks.
 * @param sourceAccountId - The Redbark profile being projected.
 * @param remoteIds - Provider IDs returned on the page being committed.
 */
export const mergeRedbarkDuplicates = async (
    sql: Transaction,
    sourceAccountId: string,
    remoteIds: string[],
): Promise<void> => {
    // A shared ID and corroborating bank fields distinguish a re-link from lookalike payments
    await sql`
        with candidates as materialized (
            select link."user", t.user_redbark_id, t.id, t.duplicate_of_id,
                a.remote_connection_id, a.created_at, nullif(btrim(t.reference),'') as reference,
                (a.deleted_at is null and resource.deleted_at is null and resource.resource_id is not null) as active,
                jsonb_build_array(t.user_redbark_id, a.provider, a.institution_id, a.type, a.is_livemode,
                    substring(btrim(a.account_number) from '[0-9]{4}$'),
                    t.remote_id, t.date, t.amount, upper(t.currency), t.description) as identity
            from stash.user_redbark link
            join stash.redbark_transaction t on t.user_redbark_id=link.id
            join stash.redbark_account a on a.user_redbark_id=link.id and a.id=t.account_id and a."user"=link."user"
            left join stash.redbark_resource resource on resource.source_account_id=link.remote_id
                and resource.kind='transaction' and resource.scope_id=a.remote_id and resource.resource_id=t.remote_id
            where link.remote_id=${sourceAccountId} and t.remote_id=any(${remoteIds}::text[])
                and a.category='banking' and a.provider<>'documents'
                and a.institution_id is not null and nullif(a.remote_connection_id,'') is not null
                and btrim(a.account_number) ~ '[0-9]{4}$' and a.type is not null and a.is_livemode is not null
                and lower(t.status) in ('posted','booked')
                and t.date is not null and t.amount is not null and t.currency is not null
                and nullif(btrim(t.description),'') is not null
        ), eligible as (
            select identity from candidates group by identity
            having count(*)>1 and count(*)=count(distinct remote_connection_id)
                and count(distinct reference)<=1 and bool_or(active and duplicate_of_id is null)
        ), preferred as (
            select distinct on (identity) identity,id from candidates
            where active and duplicate_of_id is null and identity in (select identity from eligible)
            order by identity,created_at desc,id desc
        )
        select stash.merge_merchant_corrected_redbark_transaction(source."user",source.user_redbark_id,source.id,target.id)
        from candidates source join preferred target using (identity)
        where source.id<>target.id and source.duplicate_of_id is null`;
};

/**
 * Promote a still-active alias after the bank removes the current projection.
 *
 * @param sql - The cycle reconciliation transaction with the owner locks held.
 * @param sourceAccountId - The Redbark profile whose obsolete rows were just retired.
 */
export const restoreRedbarkDuplicates = async (
    sql: Transaction,
    sourceAccountId: string,
): Promise<void> => {
    // Recover only relationships already established by the import's stronger identity check
    const promotions = await sql<{ promoted: boolean }[]>`
        with available as materialized (
            select distinct on (canonical.id) link."user", canonical.user_redbark_id,
                canonical.id as old_id, alias.id as new_id
            from stash.user_redbark link
            join stash.redbark_transaction alias
                on alias.user_redbark_id=link.id and alias.duplicate_of_id is not null
            join stash.redbark_transaction canonical
                on canonical.user_redbark_id=link.id and canonical.id=alias.duplicate_of_id
            join stash.redbark_account a on a.user_redbark_id=link.id and a.id=alias.account_id
                and a."user"=link."user" and a.deleted_at is null
            join stash.redbark_resource resource on resource.source_account_id=link.remote_id
                and resource.kind='transaction' and resource.scope_id=a.remote_id
                and resource.resource_id=alias.remote_id and resource.deleted_at is null
            where link.remote_id=${sourceAccountId} and canonical.deleted_at is not null
                and canonical.duplicate_of_id is null
            order by canonical.id, a.created_at desc, alias.id desc
        )
        select stash.promote_redbark_transaction("user",user_redbark_id,old_id,new_id) as promoted from available`;

    // A changed relationship must roll back retirement so a later sync can retry it
    if (promotions.some((row) => !row.promoted))
        throw new Error("Unable to restore a live Redbark transaction");
};
