const BUILD_PLACEHOLDER = "build-only-not-a-deployment-secret-000000";
const REPEATED_SHORT_PATTERN = /^(.{1,8})\1{3,}$/su;

/**
 * Reject the published build placeholder and short repeating patterns at runtime.
 *
 * @param secret - The configured authentication secret, if present.
 *
 * @returns Whether the secret passes the deployment's minimum checks.
 *
 * @remarks
 * Use cryptographically generated, independent key material for each deployment.
 * Format and these checks cannot establish the entropy of an arbitrary string.
 */
export const usableAuthSecret = (secret: string | undefined): boolean =>
    typeof secret === "string" &&
    secret.length >= 32 &&
    secret !== BUILD_PLACEHOLDER &&
    !REPEATED_SHORT_PATTERN.test(secret);
