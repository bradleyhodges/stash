import { expect, it } from "vitest";

import {
    nextSetupPosition,
    previousSetupPosition,
    SETUP_STEPS,
} from "../../app/components/setup/step-config";
import { formSchema } from "../../app/schemas/setup/form";

const input = {
    name: "Bradley",
    username: "bradley",
    email: "bradley@example.com",
    password: "  twelve characters  ",
    confirmPassword: "  twelve characters  ",
    acceptFinancialAdvice: true,
    currency: "AUD",
    timezone: "Australia/Perth",
    yearOfBirth: "1990",
    holidaysCountry: "AU",
    holidaysState: "WA",
    redbarkApiKey: "",
    servicesMode: "manual",
    stashProProductKey: "",
    manualServices: {
        coinmarketcapApiKey: "",
        goldapiApiKey: "",
        openaiApiKey: "",
    },
};

it("requires an email and twelve-character password while preserving password spaces", () => {
    const result = formSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.password).toBe(input.password);
    expect(formSchema.safeParse({ ...input, email: undefined }).success).toBe(
        false,
    );
    expect(
        formSchema.safeParse({
            ...input,
            password: "shortsecret",
            confirmPassword: "shortsecret",
        }).success,
    ).toBe(false);
});

it("validates the selected region against its country and permits countries without states", () => {
    expect(
        formSchema.safeParse({ ...input, holidaysState: "XX" }).success,
    ).toBe(false);
    expect(
        formSchema.safeParse({ ...input, holidaysCountry: "ZZ" }).success,
    ).toBe(false);
    expect(
        formSchema.safeParse({
            ...input,
            holidaysCountry: "SG",
            holidaysState: "",
        }).success,
    ).toBe(true);
});

it("requires a product key only for the Pro branch and supports empty optional provider keys", () => {
    expect(formSchema.safeParse(input).success).toBe(true);
    expect(
        formSchema.safeParse({ ...input, servicesMode: "stash-pro" }).success,
    ).toBe(false);
    expect(
        formSchema.safeParse({
            ...input,
            servicesMode: "stash-pro",
            stashProProductKey: "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
        }).success,
    ).toBe(true);
});

it("assigns each setup branch its own position", () => {
    expect(new Set(SETUP_STEPS.map((step) => step.position)).size).toBe(
        SETUP_STEPS.length,
    );
    expect(nextSetupPosition(97)).toBe(7);
    expect(nextSetupPosition(98)).toBe(7);
    expect(previousSetupPosition(7, "manual")).toBe(98);
    expect(previousSetupPosition(7, "stash-pro")).toBe(97);
    expect(previousSetupPosition(97, "stash-pro")).toBe(6);
    expect(previousSetupPosition(99, "manual")).toBe(1);
});

it("reports mismatched passwords before later setup fields are completed", () => {
    const result = formSchema.safeParse({
        name: "Bradley",
        username: "bradley",
        password: "password-one",
        confirmPassword: "password-two",
    });

    expect(result.success).toBe(false);

    if (result.success) {
        throw new Error("Expected setup form validation to fail");
    }

    expect(result.error.issues).toEqual(
        expect.arrayContaining([
            expect.objectContaining({
                path: ["confirmPassword"],
                message: "The passwords you entered do not match",
            }),
        ]),
    );
});
