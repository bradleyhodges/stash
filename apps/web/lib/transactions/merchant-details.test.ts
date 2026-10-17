import {
    merchantDetails,
    merchantDomain,
} from "@repo/database/merchants/identity";
import { expect, it } from "vitest";

it("groups verified chain domains while retaining independent businesses", () => {
    expect(
        merchantDetails({
            brand: "Woolworths Stirling Central",
            domain: "woolworths.com.au",
            entity: "Registered company",
        }),
    ).toMatchObject({ brand: "Woolworths", entity: "Registered company" });
    expect(
        merchantDetails({
            brand: "Amazing Amazon",
            domain: "amazingamazon.com.au",
        })?.brand,
    ).toBe("Amazing Amazon");
});
it("shapes only business details and rejects unsafe website links", () => {
    expect(
        merchantDetails({
            brand: "Store",
            help: "javascript:alert(1)",
            domain: "localhost",
            evidence: ["private metadata"],
        }),
    ).toEqual({
        brand: "Store",
        domain: null,
        entity: null,
        description: null,
        help: null,
        abn: null,
        phone: null,
    });
    expect(merchantDomain("127.0.0.1")).toBeNull();
    expect(merchantDomain("example.internal")).toBeNull();
    expect(merchantDetails(null)).toBeNull();
});
