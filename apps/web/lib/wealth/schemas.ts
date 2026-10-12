export * from "@repo/database/wealth/schemas";

import { wireSchema } from "@repo/database/records/wire/schema";
import {
    privateWealthCommand,
    privateWealthState,
    publicWealthCommand,
    publicWealthState,
} from "@repo/database/records/wire/wealth";
import {
    wealthCommandSchema as rawCommand,
    wealthStateSchema as rawState,
} from "@repo/database/wealth/schemas";

export const wealthCommandSchema = wireSchema(
    rawCommand,
    privateWealthCommand,
    publicWealthCommand,
);
export const wealthStateSchema = wireSchema(
    rawState,
    privateWealthState,
    publicWealthState,
);
