import { expect, it } from "vitest";
import { formSchema } from "../../app/schemas/setup/form";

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
