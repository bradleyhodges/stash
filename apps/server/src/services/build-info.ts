import { version } from "../../../../package.json";
import type { Environment } from "../config.js";

const SOURCE_COMMIT_FORMAT = /^[a-f0-9]{7,64}$/;

declare const __STASH_SOURCE_COMMIT__: string | null;

interface BuildInfo {
    version: string;
    commit: string | null;
}

/**
 * Reports the packaged version and source revision used by backup and runtime metadata.
 *
 * @param env - The revision source when running from an unbundled checkout.
 *
 * @returns The version and validated commit identifier, when available.
 */
export const buildInfo = (env: Environment = process.env): BuildInfo => {
    // Use the bundled revision when the packager provided one
    const candidate =
        typeof __STASH_SOURCE_COMMIT__ === "undefined"
            ? env.STASH_SOURCE_COMMIT
            : __STASH_SOURCE_COMMIT__;

    return {
        version,
        commit:
            candidate && SOURCE_COMMIT_FORMAT.test(candidate)
                ? candidate
                : null,
    };
};
