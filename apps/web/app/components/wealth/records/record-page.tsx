import { DomainError } from "@repo/database/query";
import {
    fromPublicId,
    IdentifierError,
} from "@repo/database/records/identifiers";
import {
    type RecordKind,
    recordResourceKind,
} from "@repo/database/records/links";
import { readRecord } from "@repo/database/records/read";
import type { RecordDetail } from "@repo/database/records/types";
import { publicRecordDetail } from "@repo/database/records/wire/detail";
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
        const user = await requireWealthUser();
        const localId = fromPublicId(recordResourceKind(kind), id);
        detail = publicRecordDetail(await readRecord(user, kind, localId));
    } catch (error) {
        if (error instanceof IdentifierError) notFound();
        if (error instanceof DomainError && error.status === 404) notFound();
        if (error instanceof WealthAccessError && error.status === 401)
            redirect("/auth");
        reportWealthFailure("record_detail", error);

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
