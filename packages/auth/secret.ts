const buildPlaceholder = "build-only-not-a-deployment-secret-000000";
const repeatedShortPattern = /^(.{1,8})\1{3,}$/su;

/**
 * Reject the published build placeholder and short repeating patterns at runtime.
 * Use cryptographically generated, independent key material for each deployment.
 * Format and these checks cannot establish the entropy of an arbitrary string.
 */
export const usableAuthSecret = (secret: string | undefined): boolean =>
    typeof secret === "string" &&
    secret.length >= 32 &&
    secret !== buildPlaceholder &&
    !repeatedShortPattern.test(secret);
