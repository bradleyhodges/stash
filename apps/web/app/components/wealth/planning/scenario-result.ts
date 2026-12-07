/** Invalid scenarios stay visible rather than substituting a zero result. */
export const scenarioResult = <T>(
    calculate: () => T,
): { result: T; error: null } | { result: null; error: string } => {
    try {
        return { result: calculate(), error: null };
    } catch (failure) {
        return {
            result: null,
            error:
                failure instanceof Error
                    ? failure.message
                    : "Check your scenario inputs.",
        };
    }
};
