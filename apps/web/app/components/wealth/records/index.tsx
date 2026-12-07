import { DomainError } from "@repo/database/query";
import { readRecord } from "@repo/database/records/read";
import { publicRecordDetail } from "@repo/database/records/wire/detail";
import {
    fromPublicId,
    IdentifierError,
} from "@repo/shared/records/identifiers";
import {
    type RecordKind,
    recordResourceKind,
} from "@repo/shared/records/links";
import type { RecordDetail } from "@repo/shared/records/types";
import { notFound, redirect } from "next/navigation";
import type { ReactElement } from "react";
import {
    reportWealthFailure,
    requireWealthUser,
    WealthAccessError,
} from "@/lib/wealth/server";
import { TextLink } from "../shared/text-link";
import { Workspace } from "../shared/workspace";
import { RecordDialog } from "./dialog";
import { recordCollection } from "./navigation";

/**
 * Opens a direct record link through the same authorized modal as in-app navigation.
 *
 * @param props - The record kind and public identifier from the route.
 *
 * @returns The record workspace or an error workspace for an unavailable service.
 */
export const RecordPage = async ({
    kind,
    id,
}: {
    kind: RecordKind;
    id: string;
}): Promise<ReactElement> => {
    let detail: RecordDetail;

    try {
        // Check the session before resolving the public identifier and reading its owner-scoped record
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
};
