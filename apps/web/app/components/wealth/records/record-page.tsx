import { DomainError } from "@repo/database/query";
import type { RecordKind } from "@repo/database/records/links";
import { readRecord } from "@repo/database/records/read";
import type { RecordDetail } from "@repo/database/records/types";
import { notFound, redirect } from "next/navigation";
import {
    reportWealthFailure,
    requireWealthUser,
    WealthAccessError,
} from "@/lib/wealth/server";
import { TextLink } from "../shared/text-link";
import { Workspace } from "../shared/workspace";
import { recordCollection } from "./navigation";
import { RecordDialog } from "./record-dialog";

/** Direct and in-app visits share the same authorization and modal destination. */
export async function RecordPage({
    kind,
    id,
}: {
    kind: RecordKind;
    id: string;
}) {
    let detail: RecordDetail;
    try {
        detail = await readRecord(await requireWealthUser(), kind, id);
    } catch (error) {
        if (error instanceof DomainError && error.status === 404) notFound();
        if (error instanceof WealthAccessError && error.status === 401)
            redirect("/auth");
        reportWealthFailure("record_detail");
        return (
            <Workspace title="Unable to load this record">
                <p>
                    Try opening it again shortly. Your information has not been
                    changed.
                </p>
                <TextLink href={recordCollection(kind)}>
                    Return to your records
                </TextLink>
            </Workspace>
        );
    }
    const name =
        detail.kind === "employment"
            ? (detail.record.employerName ?? "Employment")
            : detail.kind === "employer"
              ? detail.record.legalName
              : detail.record.name;
    return (
        <Workspace title={name}>
            <TextLink href={recordCollection(kind)}>
                Return to your records
            </TextLink>
            <RecordDialog key={`${kind}:${id}`} detail={detail} />
        </Workspace>
    );
}
