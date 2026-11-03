#!/usr/bin/env node
/**
 * @file Entry point for `pnpm bump-kumo-ui`.
 *
 * This bootstrap has no imports beyond Node built-ins so that an unsupported
 * runtime gets an actionable message instead of a syntax or resolution
 * error. The work lives in `lib/main.mjs`.
 *
 * @see ./README.md for usage, behaviour and exit codes.
 */

/** Minimum supported Node.js version (matches the root `engines` field). */
const MINIMUM_NODE = [22, 19, 0];

/**
 * Compare the running Node.js version against {@link MINIMUM_NODE}.
 *
 * @returns {boolean} `true` when the runtime is new enough.
 */
const isSupportedNode = () => {
    const current = process.versions.node.split(".").map(Number);

    for (let index = 0; index < MINIMUM_NODE.length; index++) {
        const actual = current[index] ?? 0;
        const required = MINIMUM_NODE[index] ?? 0;

        if (actual !== required) return actual > required;
    }

    return true;
};

if (!isSupportedNode()) {
    process.stderr.write(
        `\n  ✖ bump-kumo-ui needs Node.js ${MINIMUM_NODE.join(".")} or newer (found ${process.versions.node}).\n\n`,
    );
    process.exitCode = 2;
} else {
    try {
        const { main } = await import("./lib/main.mjs");
        const code = await main(process.argv.slice(2));

        process.exitCode = code;

        // Exit promptly even if a formatter plugin left a handle open, but
        // give buffered output a moment to flush first.
        setTimeout(() => process.exit(code), 1500).unref();
    } catch (error) {
        process.stderr.write(
            `\n  ✖ bump-kumo-ui failed to start: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n\n`,
        );
        process.exitCode = 1;
    }
}
