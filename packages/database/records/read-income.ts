import "server-only";

import type { RecordDetail } from "@repo/shared/records/types";
import { queryRecordResult, sql } from "../drizzle/query";
import { readIncomeDetailChoices } from "../income/detail-choices";
import { propertyDto } from "../income/dto";
import { employerReferences, incomeEmployersQuery } from "../income/queries";
import {
    employerDto,
    employmentDto,
    rentalDto,
    stripeDto,
} from "../income/read";
import { queryData, queryTimeout } from "../query";
import type { DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import { ownedRecord, unavailable } from "./owned";

/** Reads an employer visible to the owner by its stored identity. */
const employer = async (
    db: DatabaseClient,
    user: string,
    id: string,
): Promise<ReturnType<typeof employerDto> | null> => {
    const row = queryData(
        await incomeEmployersQuery(db, user, {
            ids: [id],
            signal: queryTimeout(),
        }),
    );

    return row?.[0] ? employerDto(row[0]) : null;
};

/** Loads an owned income record and the choices used by its editor. */
export const readIncomeRecord = async (
    db: DatabaseClient,
    user: string,
    kind: "employment" | "rental" | "employer" | "stripe",
    id: string,
): Promise<RecordDetail> => {
    if (kind === "employer")
        return {
            kind,
            record: (await employer(db, user, id)) ?? unavailable(),
        };
    if (kind === "stripe")
        return {
            kind,
            record: stripeDto(
                await ownedRecord(db, "stripe_connection", user, id),
            ),
        };
    if (kind === "employment") {
        const row = await ownedRecord(db, "employment", user, id);
        const [state, company] = await Promise.all([
            readIncomeDetailChoices(db, user, kind, row.linked_pay_account),
            row.employer
                ? employerReferences(db, user, [row.employer]).then((rows) =>
                      rows[0] ? employerDto(rows[0]) : null,
                  )
                : null,
        ]);
        const record = employmentDto(row, company ? [company] : []);

        return {
            kind,
            record,
            state: {
                ...state,
                references: {
                    ...state.references,
                    employments: [record, ...state.references.employments],
                    employers: company
                        ? [company, ...state.references.employers]
                        : state.references.employers,
                },
            },
        };
    }
    const row = await ownedRecord(db, "rental_income", user, id);
    const [state, property] = await Promise.all([
        readIncomeDetailChoices(db, user, kind, row.linked_account),
        queryRecordResult<Pick<Tables<"property">, "id" | "name" | "currency">>(
            db,
            sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."currency" from stash."property" t  where t."user" = ${user} and t."id" = ${row.property_id} limit ${2} offset ${0}) q`,
            queryTimeout(),
        ).then((result) => queryData(result) ?? unavailable()),
    ]);
    const record = rentalDto(row, property.name ?? "Property");

    return {
        kind,
        record,
        state: {
            ...state,
            references: {
                ...state.references,
                rentals: [record, ...state.references.rentals],
                properties: [
                    propertyDto(property),
                    ...state.references.properties,
                ],
            },
        },
    };
};
