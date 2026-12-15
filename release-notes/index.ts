import alpha082 from "./0.8.2.json" with { type: "json" };
import alpha090 from "./0.9.0.json" with { type: "json" };
import alpha091 from "./0.9.1.json" with { type: "json" };

/** Explicit imports keep this catalogue compatible with Next.js. Add approved Stash JSON releases here. */
export const releaseNotesFiles: Record<string, unknown> = {
    "0.8.2": alpha082,
    "0.9.0": alpha090,
    "0.9.1": alpha091,
};
