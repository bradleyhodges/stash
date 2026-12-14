import "server-only";

import { toPublicId } from "@repo/shared/records/identifiers";
import type {
    CategoryGroup,
    CategoryItem,
    categoryCommand,
} from "@repo/shared/transactions/categories";
import { MAX_TRANSACTION_CATEGORY_ROWS } from "@repo/shared/transactions/category-limits";
import type { z } from "zod";
import { DomainError } from "../query";
import {
    inTransaction,
    lockOwner,
    requireRow,
    type Transaction,
} from "../transaction";

type Command = z.output<typeof categoryCommand>;

/** Returns the owner's ordered tree, including empty groups and linked Redbark labels. */
export const readCategorySettings = (user: string): Promise<CategoryGroup[]> =>
    inTransaction((sql) => catalogue(sql, user));

/** Applies one edit under the same owner lock as budgets, Redbark imports and reviews. */
export const writeCategorySettings = (
    user: string,
    command: Command,
): Promise<CategoryGroup[]> =>
    inTransaction(async (sql) => {
        await lockOwner(sql, user);

        // Validate the types and ownership of both ends before changing any relationship
        if (command.action === "link") {
            await linkSource(sql, user, command);
        } else if (command.action === "delete") {
            await removeCategory(sql, user, command);
        } else {
            if (command.parentId)
                await owned(sql, user, command.parentId, true);

            const item = command.id
                ? await owned(sql, user, command.id, !command.parentId)
                : null;
            if (command.action === "move") {
                await moveCategory(sql, user, command);
            } else {
                await saveCategory(
                    sql,
                    user,
                    command,
                    item?.parent_id !== command.parentId,
                );
            }
        }

        // Return the committed ordering and counts together so a follow-up edit has current IDs
        return catalogue(sql, user);
    });

/** Reads usage in bulk and exposes only connection-independent public identifiers. */
const catalogue = async (
    sql: Transaction,
    user: string,
): Promise<CategoryGroup[]> => {
    const rows = await sql<CategoryItem[]>`
        with used as (
            select category from stash.budget_assignment where "user"=${user}
            union select category from stash.transaction_rule where "user"=${user}
            union select category from stash.transaction_annotation where "user"=${user}
        )
        select c.id, c.name, c.parent_id as "parentId", c.colour, c.icon, c.tabler_icon as "tablerIcon",
            (c.parent_id is not null and used.category is not null) as linked,
            coalesce((
                select json_agg(json_build_object('id',r.id,'name',r.name) order by r.name,r.id)
                from stash.redbark_category r join stash.user_redbark u on u.id=r.user_redbark_id
                where r.stash_category_id=c.id and u."user"=c."user" and r.deleted_at is null
            ),'[]'::json) as sources
        from stash.category c left join used on used.category=c.name
        where c."user"=${user} order by c.parent_id nulls first, c.position, c.name`;

    // Groups precede their children even when a group and a leaf have the same label
    const groups = new Map<string, CategoryGroup>();
    for (const row of rows) {
        const item = {
            ...row,
            id: toPublicId("category", row.id),
            parentId: row.parentId && toPublicId("category", row.parentId),
            sources: row.sources.map((source) => ({
                ...source,
                id: toPublicId("category", source.id),
            })),
        };
        if (row.parentId) groups.get(row.parentId)?.categories.push(item);
        else groups.set(row.id, { ...item, categories: [] });
    }

    return [...groups.values()];
};

type OwnedRow = { id: string; name: string; parent_id: string | null };

/** Rejects foreign references, missing choices and attempts to add a third level. */
const owned = async (
    sql: Transaction,
    user: string,
    id: string,
    group?: boolean,
): Promise<OwnedRow> => {
    const row = requireRow(
        await sql<OwnedRow[]>`
        select id, name, parent_id from stash.category where "user"=${user} and id=${id}`,
        "This category or group is no longer available.",
    );
    if (group !== undefined && group !== (row.parent_id === null))
        throw new DomainError("Choose an available category or group.");

    return row;
};

/** Checks normalized names using the exact same comparison as the importer's unique index. */
const saveCategory = async (
    sql: Transaction,
    user: string,
    command: Extract<Command, { action: "save" }>,
    append: boolean,
): Promise<void> => {
    const { id, parentId, name, colour, tablerIcon, icon } = command;
    const [check] = await sql<
        { duplicate: boolean; reserved: boolean; total: number }[]
    >`
        select bool_or(stash.category_key(name)=stash.category_key(${name}) and id is distinct from ${id ?? null}) as duplicate,
            stash.category_key(${name})='uncategorised' as reserved, count(*)::int as total
        from stash.category where "user"=${user} and (parent_id is null)=${parentId === null}`;
    if (check.duplicate)
        throw new DomainError(
            parentId
                ? "A category with this name already exists."
                : "A group with this name already exists.",
        );
    if (parentId && check.reserved)
        throw new DomainError("Choose a name other than Uncategorised.");
    if (!id && check.total >= MAX_TRANSACTION_CATEGORY_ROWS)
        throw new DomainError("Remove an unused item before adding another.");

    // Only a new row or a change of group should move the item to the end
    const values = {
        name,
        parent_id: parentId,
        colour,
        tabler_icon: tablerIcon,
        icon,
        customised: true,
    };
    const position = sql`(select coalesce(max(position),-1)+1 from stash.category where "user"=${user} and parent_id is not distinct from ${parentId})`;
    if (!id) {
        await sql`insert into stash.category ${sql({ ...values, user, position })}`;
        return;
    }

    // The rename trigger updates annotations, rules, assignments and editor revision together
    await sql`update stash.category set ${sql(values)}, position=${append ? position : sql`position`}
        where "user"=${user} and id=${id}`;
};

/** Reorders just the destination list and accepts a cross-group move into an empty group. */
const moveCategory = async (
    sql: Transaction,
    user: string,
    command: Extract<Command, { action: "move" }>,
): Promise<void> => {
    const { id, parentId, index } = command;
    const rows = await sql<{ id: string }[]>`select id from stash.category
        where "user"=${user} and parent_id is not distinct from ${parentId} and id<>${id}
        order by position, name`;
    const order = rows.map((row) => row.id);
    order.splice(index, 0, id);

    // Preserve synced metadata on siblings that only shifted by one position
    await sql`update stash.category c set position=o.rank-1, parent_id=${parentId},
        customised=c.customised or c.id=${id}
        from unnest(${order}::text[]) with ordinality o(id, rank)
        where c."user"=${user} and c.id=o.id`;
};

/** Routes a Redbark user category to a different local choice, keeping the provider payload intact. */
const linkSource = async (
    sql: Transaction,
    user: string,
    command: Extract<Command, { action: "link" }>,
): Promise<void> => {
    await owned(sql, user, command.categoryId, false);

    // Only leaf-to-leaf mappings may affect transaction categorisation
    requireRow(
        await sql`update stash.redbark_category r set stash_category_id=${command.categoryId}
        from stash.user_redbark u, stash.category c
        where r.id=${command.sourceId} and r.user_redbark_id=u.id and u."user"=${user}
            and c.id=r.stash_category_id and c."user"=u."user" and c.parent_id is not null
            and r.deleted_at is null returning r.id`,
        "This Redbark category is no longer available.",
    );
    await sql`update stash.category set customised=true where "user"=${user} and id=${command.categoryId}`;
};

/** Merges references before deletion and refuses to discard children or financial history. */
const removeCategory = async (
    sql: Transaction,
    user: string,
    command: Extract<Command, { action: "delete" }>,
): Promise<void> => {
    const item = await owned(sql, user, command.id);
    const group = item.parent_id === null;
    const replacement = command.replacementId
        ? await owned(sql, user, command.replacementId, group)
        : null;
    if (replacement?.id === item.id)
        throw new DomainError("Choose a different destination.");

    if (!replacement) {
        // Recheck live references in case a rule, assignment or import arrived after the dialog opened
        const [usage] = await sql<{ linked: boolean }[]>`select
            exists (select 1 from stash.category where "user"=${user} and parent_id=${item.id})
            or exists (select 1 from stash.redbark_category where stash_category_id=${item.id} and deleted_at is null)
            or (${!group} and (
                exists (select 1 from stash.budget_assignment where "user"=${user} and category=${item.name})
                or exists (select 1 from stash.transaction_annotation where "user"=${user} and category=${item.name})
                or exists (select 1 from stash.transaction_rule where "user"=${user} and category=${item.name})
            )) as linked`;
        if (usage.linked)
            throw new DomainError(
                "This item is in use. Choose a replacement before deleting it.",
            );
    } else {
        // Keep Redbark identities bound to the chosen destination across future imports
        await sql`update stash.category set customised=true where "user"=${user} and id=${replacement.id}`;
        await sql`update stash.redbark_category set stash_category_id=${replacement.id}
            where stash_category_id=${item.id} and user_redbark_id in (select id from stash.user_redbark where "user"=${user})`;
        if (group)
            await sql`update stash.category set parent_id=${replacement.id}, customised=true where "user"=${user} and parent_id=${item.id}`;
    }

    if (!group)
        await sql`select stash.replace_category_name(${user}, ${item.name}, ${replacement?.name ?? null})`;
    await sql`delete from stash.category where "user"=${user} and id=${item.id}`;
};
