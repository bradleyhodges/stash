import { version } from "../../../../package.json";
import type { Environment } from "../config.js";

declare const __STASH_SOURCE_COMMIT__: string | null;

/** Production bundles capture the source revision; source development can supply it explicitly. */
export function buildInfo(env: Environment = process.env) {
    const candidate =
        typeof __STASH_SOURCE_COMMIT__ === "undefined"
            ? env.STASH_SOURCE_COMMIT
            : __STASH_SOURCE_COMMIT__;

    return {
        version,
        commit:
            candidate && /^[a-f0-9]{7,64}$/.test(candidate) ? candidate : null,
    };
}
