import { recordHref, recordLink } from "@repo/database/records/links";
import { transactionHref } from "@repo/database/records/transaction-links";
import {
    privateWealthCommand,
    publicWealthCommand,
    publicWealthResult,
} from "@repo/database/records/wire/wealth";
import { describe, expect, it } from "vitest";

import { wealthCommandSchema } from "./schemas";

const id = "01M4QMYT73B7FANB0FQAXJ26CM";
const requestId = "9463138b-a6d5-4dcd-9561-015dc83a3e72";

describe("wealth public identifiers", () => {
    it("builds prefixed URLs and preserves creation routes", () => {
        expect(recordHref("stripe", id)).toBe(
            `/income/stripe/connection_${id}`,
        );
        expect(recordLink("property", id)).toEqual({
            type: "property",
            id: `property_${id}`,
            href: `/property/property_${id}`,
        });
        expect(recordHref("property", "new")).toBe("/property/new");
        expect(transactionHref({ id, connectionId: id, accountId: id })).toBe(
            `/transactions/txn_${id}?connection=connection_${id}&account=account_${id}`,
        );
    });
    it("keeps public form validation prefixed and decodes only at the server boundary", () => {
        const command = {
            action: "account.nickname" as const,
            requestId,
            id: `account_${id}`,
            nickname: "Credit Card",
        };
        expect(wealthCommandSchema.parse(command)).toEqual(command);
        expect(privateWealthCommand(command).requestId).toBe(requestId);
        expect(publicWealthCommand(privateWealthCommand(command))).toEqual(
            command,
        );
        expect(wealthCommandSchema.safeParse({ ...command, id }).success).toBe(
            false,
        );
        expect(
            wealthCommandSchema.safeParse({ ...command, id: `property_${id}` })
                .success,
        ).toBe(false);
        expect(publicWealthResult(command, { success: true, id })).toEqual({
            success: true,
            id: `account_${id}`,
        });
    });
});
