import "server-only";
import {
    employerDto,
    employmentDto,
    readIncomeState,
    rentalDto,
    stripeDto,
} from "../income/read";
import { queryData, queryTimeout } from "../query";
import type { SupabaseClient } from "../server";
import { ownedRecord, unavailable } from "./owned";
import type { RecordDetail } from "./types";

async function employer(db: SupabaseClient, user: string, id: string) {
    const own = queryData(
        await db
            .from("employer")
            .select("*")
            .eq("id", id)
            .eq("user", user)
            .is("deleted_at", null)
            .abortSignal(queryTimeout())
            .maybeSingle(),
    );
    if (own) return employerDto(own);
    const reference = queryData(
        await db
            .from("employment")
            .select("id")
            .eq("user", user)
            .eq("employer", id)
            .is("deleted_at", null)
            .limit(1)
            .abortSignal(queryTimeout())
            .maybeSingle(),
    );
    if (!reference) return null;
    const shared = queryData(
        await db
            .from("employer")
            .select("*")
            .eq("id", id)
            .is("user", null)
            .is("deleted_at", null)
            .abortSignal(queryTimeout())
            .maybeSingle(),
    );
    return shared ? employerDto(shared) : null;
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
            readIncomeState(user),
            row.employer ? employer(db, user, row.employer) : null,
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
        readIncomeState(user),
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
                    {
                        id: property.id,
                        name: property.name ?? "Property",
                        currency: property.currency,
                    },
                    ...state.references.properties,
                ],
            },
        },
    };
}
