interface FormSchema {
    safeParse: (value: unknown) =>
        | { success: true }
        | {
              success: false;
              error: {
                  issues: readonly {
                      path: readonly PropertyKey[];
                      message: string;
                  }[];
              };
          };
}

/** Preserve schema paths so fields and tabs can report all validation failures together. */
export const schemaErrors = (
    schema: FormSchema,
    value: unknown,
    prefix: string = "",
): Record<string, string> => {
    const parsed = schema.safeParse(value);
    if (parsed.success) return {};

    return Object.fromEntries(
        parsed.error.issues.map((issue) => [
            `${prefix}${issue.path.join(".")}`,
            issue.message,
        ]),
    );
};
