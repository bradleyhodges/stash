import createArcjet, {
    type ArcjetBotCategory,
    type ArcjetWellKnownBot,
    detectBot,
    request,
    shield,
} from "@arcjet/next";
import { keys } from "./keys";

export * from "@arcjet/next";

const ARCJET_KEY = keys().SECRET_ARCJET_APIKEY;

const arcjet = ARCJET_KEY
    ? createArcjet({
          key: ARCJET_KEY,
          characteristics: ["ip.src"],
          // Apply Shield before adding request-specific rules
          rules: [shield({ mode: "LIVE" })],
      })
    : null;

/**
 * Checks a request against the configured Shield and bot rules when Arcjet is enabled.
 *
 * @param allow - Bot identifiers and categories that may access the route.
 * @param sourceRequest - The request to check or the current Next.js request when omitted.
 *
 * @throws {Error} If Arcjet denies the request.
 */
const _secure = async (
    allow: (ArcjetWellKnownBot | ArcjetBotCategory)[],
    sourceRequest?: Request,
): Promise<void> => {
    if (!arcjet) return;

    // Use the caller's request when available to avoid rereading the Next.js context
    const req = sourceRequest ?? (await request());
    const decision = await arcjet
        .withRule(detectBot({ mode: "LIVE", allow }))
        .protect(req);

    if (!decision.isDenied()) return;

    // Keep the provider's decision in the diagnostic log and throw the corresponding application error
    console.warn(
        `Arcjet decision: ${JSON.stringify(decision.reason, null, 2)}`,
    );

    if (decision.reason.isBot()) throw new Error("No bots allowed");
    if (decision.reason.isRateLimit()) throw new Error("Rate limit exceeded");

    throw new Error("Access denied");
};
