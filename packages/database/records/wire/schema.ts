import { z } from "zod/v4";

/** Validate wire identifiers while reusing all internal business validation and defaults. */
export const wireSchema = <T>(
    schema: {
        safeParse(input: unknown):
            | { success: true; data: T }
            | {
                  success: false;
                  error: {
                      issues: readonly {
                          path: PropertyKey[];
                          message: string;
                      }[];
                  };
              };
    },
    decode: (value: T) => T,
    encode: (value: T) => T,
): z.ZodPipe<z.ZodUnknown, z.ZodTransform<T, unknown>> => {
    return z.unknown().transform((input, context): T => {
        let decoded: T;
        try {
            decoded = decode(input as T);
        } catch {
            context.addIssue({
                code: "custom",
                message: "Use a valid prefixed record ID",
            });

            return z.NEVER;
        }
        const parsed = schema.safeParse(decoded);
        if (!parsed.success) {
            for (const issue of parsed.error.issues)
                context.addIssue({
                    code: "custom",
                    path: issue.path,
                    message: issue.message,
                });

            return z.NEVER;
        }

        return encode(parsed.data);
    });
};
