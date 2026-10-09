import _arcjet, {
    type ArcjetBotCategory,
    type ArcjetWellKnownBot,
    detectBot,
    request,
    shield,
} from "@arcjet/next";
import { keys } from "./keys";

const arcjetKey = keys().SECRET_ARCJET_APIKEY;

export const arcjet = arcjetKey
    ? _arcjet({
          // Get your site key from https://app.arcjet.com
          key: arcjetKey,
          // Identify the user by their IP address
          characteristics: ["ip.src"],
          rules: [
              // Protect against common attacks with Arcjet Shield
              shield({
                  // Will block requests. Use "DRY_RUN" to log only
                  mode: "LIVE",
              }),
              // Other rules are added in different routes
          ],
      })
    : null;
export * from "@arcjet/next";

export const secure = async (
    allow: (ArcjetWellKnownBot | ArcjetBotCategory)[],
    sourceRequest?: Request,
) => {
    if (!arcjet) {
        return;
    }

    const req = sourceRequest ?? (await request());
    const aj = arcjet.withRule(detectBot({ mode: "LIVE", allow }));
    const decision = await aj.protect(req);

    if (decision.isDenied()) {
        console.warn(
            `Arcjet decision: ${JSON.stringify(decision.reason, null, 2)}`,
        );

        if (decision.reason.isBot()) {
            throw new Error("No bots allowed");
        }

        if (decision.reason.isRateLimit()) {
            throw new Error("Rate limit exceeded");
        }

        throw new Error("Access denied");
    }
};
