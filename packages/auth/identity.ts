/** Only the signed JWT subject supplies session identity; client updates are ignored. */
export const authenticatedUserId = (subject: unknown): string | null =>
    typeof subject === "string" && subject.length > 0 && subject.length <= 128
        ? subject
        : null;
