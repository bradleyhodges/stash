import { object, string } from "zod";

export const signInSchema = object({
    username: string().min(1, "Username is required"),
    password: string()
        .min(1, "Password is required")
        .min(8, "Password must be more than 8 characters"),
});
