import { DomainError } from "@repo/database/query";
import { fromPublicId } from "@repo/database/records/identifiers";
import {
    publicTransaction,
    publicTransactionCategory,
} from "@repo/database/records/wire/transactions";
import { notFound } from "next/navigation";

import { TextLink } from "@/app/components/wealth/shared/text-link";
import { Workspace } from "@/app/components/wealth/shared/workspace";
import { TransactionRecordDialog } from "@/app/components/wealth/transactions/record-dialog";
import { readTransaction } from "@/lib/transactions/server";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export { metadata } from "../page";

export default async function Page({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ connection?: string; account?: string }>;
}) {
    const [{ id }, query] = await Promise.all([params, searchParams]);
    if (
        typeof query.connection !== "string" ||
        typeof query.account !== "string"
    )
        notFound();
    const user = await requireWealthUser();
    let identity: { id: string; connectionId: string; accountId: string };
    try {
        identity = {
            id: fromPublicId("txn", id),
            connectionId: fromPublicId("connection", query.connection),
            accountId: fromPublicId("account", query.account),
        };
    } catch {
        notFound();
    }
    let detail: Awaited<ReturnType<typeof readTransaction>>;
    try {
        const raw = await readTransaction(user, identity);
        detail = {
            transaction: publicTransaction(raw.transaction),
            categories: raw.categories.map(publicTransactionCategory),
        };
    } catch (error) {
        if (error instanceof DomainError && error.status === 404) notFound();
        reportWealthFailure("transaction_detail", error);

        return (
            <Workspace title="Unable to load this transaction">
                <p>Try opening it again shortly.</p>
                <TextLink href="/transactions">Return to transactions</TextLink>
            </Workspace>
        );
    }

    return (
        <Workspace title="Transactions">
            <TextLink href="/transactions">Return to transactions</TextLink>
            <TransactionRecordDialog {...detail} />
        </Workspace>
    );
}
