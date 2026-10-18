import "server-only";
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
import type { SupabaseClient } from "../server";
import { ownedRecord, unavailable } from "./owned";
import type { RecordDetail } from "./types";

async function employer(db: SupabaseClient, user: string, id: string) {
    const row = queryData(
        await incomeEmployersQuery(db, user)
            .eq("id", id)
            .abortSignal(queryTimeout())
            .maybeSingle(),
    );
    return row ? employerDto(row) : null;
}

export async function readIncomeRecord(
    db: SupabaseClient,
    user: string,
    kind: "employment" | "rental" | "employer" | "stripe",
    id: string,
): Promise<RecordDetail> {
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
        db
            .from("property")
            .select("id,name,currency")
            .eq("user", user)
            .eq("id", row.property_id)
            .abortSignal(queryTimeout())
            .maybeSingle()
            .then((result) => queryData(result) ?? unavailable()),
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
}
