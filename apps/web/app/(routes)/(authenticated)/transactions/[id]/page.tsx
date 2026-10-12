import { DomainError } from "@repo/database/query";
import { notFound } from "next/navigation";
import { TextLink } from "@/app/components/wealth/shared/text-link";
import { Workspace } from "@/app/components/wealth/shared/workspace";
import { TransactionRecordDialog } from "@/app/components/wealth/transactions/record-dialog";
import { readTransaction } from "@/lib/transactions/server";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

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
    let detail: Awaited<ReturnType<typeof readTransaction>>;
    try {
        detail = await readTransaction(user, {
            id,
            connectionId: query.connection,
            accountId: query.account,
        });
    } catch (error) {
        if (error instanceof DomainError && error.status === 404) notFound();
        reportWealthFailure("transaction_detail");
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
