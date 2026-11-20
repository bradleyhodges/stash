/** Real persistence checks inside one rollback-only transaction; no user assets are edited. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import { inTransaction, transactionClient } from "../transaction";
import type { Tables } from "../types/supabase";
import { propertyAsset, vehicleAsset } from "../wealth/read";
import { writeWealthInTransaction } from "../wealth/write";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    const rollback = Symbol("rollback");
    let verified = false;
    const user = `test-asset-details-${randomUUID()}`,
        other = `test-asset-details-${randomUUID()}`;
    try {
        try {
            await inTransaction(async (sql) => {
                for (const id of [user, other])
                    await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                const run = (input: object, owner = user) =>
                    writeWealthInTransaction(
                        sql,
                        owner,
                        wealthCommandSchema.parse({
                            ...input,
                            requestId: randomUUID(),
                        }),
                    );
                const budgets: string[] = [];
                for (const [owner, direction, currency, archived] of [
                    [user, "expense", "AUD", false],
                    [other, "expense", "AUD", false],
                    [user, "income", "AUD", false],
                    [user, "expense", "USD", false],
                    [user, "expense", "AUD", true],
                ] as const) {
                    const [b] = await sql<
                        { id: string }[]
                    >`insert into stash.budget("user",name,direction,currency,amount,frequency,next_due,deleted_at) values(${owner},'Fixture budget',${direction},${currency},100,'month','2026-10-09',${archived ? "2026-10-01" : null}) returning id`;
                    budgets.push(b.id);
                }
                const vehicle = {
                    make: "Kia",
                    model: "Cerato GT",
                    modelYear: 2024,
                    buildYear: 2023,
                    colour: "Blue",
                    vin: "KNA12345678901234",
                    registrationNumber: "1ABC123",
                    registrationState: "WA",
                    garagingState: "WA",
                    averageAnnualKms: 15000,
                    addedValueAccessories: 123.25,
                    condition: 8,
                    registrationBudgetId: budgets[0],
                    insuranceBudgetId: null,
                    servicingBudgetId: null,
                    image: null,
                };
                const asset = {
                    kind: "vehicle" as const,
                    name: "Fixture vehicle",
                    currency: "AUD",
                    purchaseValue: 40100,
                    currentValue: 36860,
                    valuationDate: "2026-10-09",
                    isPrimaryResidence: false,
                    vehicle,
                };
                const created = await run({
                    action: "asset.create",
                    asset,
                    finance: { mode: "outright" },
                });
                const readVehicle = async () => {
                    const [record] = await sql<
                        { row: Tables<"vehicle"> }[]
                    >`select to_jsonb(v) as row from stash.vehicle v where id=${created.id}`;

                    return record.row;
                };
                assert.deepEqual(
                    vehicleAsset(await readVehicle()).vehicle,
                    vehicle,
                    "Every detail must round trip through the persisted row and DTO",
                );
                await run({
                    action: "asset.update",
                    id: created.id,
                    asset: { ...asset, vehicle: undefined, name: "Renamed" },
                    liabilityIds: [],
                });
                assert.deepEqual(
                    vehicleAsset(await readVehicle()).vehicle,
                    vehicle,
                    "Old clients must not erase existing details",
                );
                await run({
                    action: "asset.update",
                    id: created.id,
                    asset: {
                        ...asset,
                        vehicle: {
                            colour: null,
                            averageAnnualKms: 0,
                            condition: 10,
                        },
                    },
                    liabilityIds: [],
                });
                assert.deepEqual(vehicleAsset(await readVehicle()).vehicle, {
                    ...vehicle,
                    colour: null,
                    averageAnnualKms: 0,
                    condition: 10,
                });
                for (const budget of budgets.slice(1)) {
                    await assert.rejects(
                        () =>
                            run({
                                action: "asset.update",
                                id: created.id,
                                asset: {
                                    ...asset,
                                    vehicle: { insuranceBudgetId: budget },
                                },
                                liabilityIds: [],
                            }),
                        /active expense budget/,
                    );
                }
                await assert.rejects(
                    () =>
                        run(
                            {
                                action: "asset.update",
                                id: created.id,
                                asset,
                                liabilityIds: [],
                            },
                            other,
                        ),
                    /Record is unavailable/,
                );
                const property = {
                    addressLine1: "10 Example Street",
                    addressLine2: "Unit 4",
                    addressCity: "Perth",
                    addressState: "WA",
                    addressPostcode: "0600",
                    moveInDate: "2020-12-21",
                    moveOutDate: null,
                    realestatePropertyId: "12345",
                };
                const home = {
                    ...asset,
                    kind: "property" as const,
                    vehicle: undefined,
                    property,
                    isPrimaryResidence: true,
                };
                const saved = await run({
                    action: "asset.create",
                    asset: home,
                    finance: { mode: "outright" },
                });
                const [record] = await sql<
                    { row: Tables<"property"> }[]
                >`select to_jsonb(p) as row from stash.property p where id=${saved.id}`;
                const syncDefaults = {
                    countryCode: null,
                    automaticValuation: false,
                    valuationSync: {
                        lastCheckedAt: null,
                        nextCheckAt: null,
                        lastErrorCode: null,
                        estimate: null,
                    },
                };
                assert.deepEqual(propertyAsset(record.row).property, {
                    ...property,
                    ...syncDefaults,
                });
                await assert.rejects(
                    () =>
                        run({
                            action: "asset.update",
                            id: saved.id,
                            asset: {
                                ...home,
                                property: { moveOutDate: "2020-01-01" },
                            },
                            liabilityIds: [],
                        }),
                    /Move-out date/,
                );
                await run({
                    action: "asset.update",
                    id: saved.id,
                    asset: {
                        ...home,
                        property: {
                            addressLine2: null,
                            moveOutDate: "2024-01-01",
                        },
                    },
                    liabilityIds: [],
                });
                const [changed] = await sql<
                    { row: Tables<"property"> }[]
                >`select to_jsonb(p) as row from stash.property p where id=${saved.id}`;
                assert.deepEqual(propertyAsset(changed.row).property, {
                    ...property,
                    ...syncDefaults,
                    realestatePropertyId: null,
                    addressLine2: null,
                    moveOutDate: "2024-01-01",
                });
                const [{ count }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from stash.asset_valuation where "user"=${user}`;
                assert.equal(
                    count,
                    2,
                    "Detail edits must not alter valuation history",
                );
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        const [{ count }] = await db<
            { count: number }[]
        >`select count(*)::int as count from stash."user" where id in (${user},${other})`;
        assert.equal(count, 0);
        console.log(
            "Vehicle/property create, update, DTO round trips, omitted/null/zero semantics, budget ownership/currency/status, occupancy dates and valuation preservation passed. Fixtures rolled back.",
        );
    } finally {
        await db.end({ timeout: 1 });
    }
}
main().catch((error) => {
    console.error(
        error instanceof assert.AssertionError
            ? error.message
            : {
                  name: error?.name,
                  code: error?.code ?? "unknown",
                  message: error?.message ?? "Verification failed",
              },
    );
    process.exitCode = 1;
});
