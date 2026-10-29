#!/usr/bin/env node
/**
 * @file Entry point for `pnpm format`.
 *
 * This bootstrap deliberately has no third-party imports: it verifies the
 * Node.js version and that the script's dev dependencies are installed, so
 * a fresh checkout gets an actionable message instead of a module-resolution
 * stack trace. The real work lives in `lib/main.mjs`.
 *
 * @see ./README.md for usage, configuration, and exit codes.
 */

/** Minimum supported Node.js version (matches the root `engines` field). */
const MINIMUM_NODE = [22, 19, 0];

/** Third-party packages this script imports. */
const DEPENDENCIES = ["chalk", "cli-progress", "ignore", "ora"];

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

/**
 * Identify which dependency (if any) a module-resolution error refers to.
 *
 * @param {unknown} error - Error thrown while importing the script.
 * @returns {string | undefined} The missing package name.
 */
const missingDependency = (error) => {
    const code = /** @type {NodeJS.ErrnoException} */ (error)?.code;

    if (code !== "ERR_MODULE_NOT_FOUND") return undefined;

    const name = /Cannot find package '([^']+)'/.exec(
        String(/** @type {Error} */ (error).message),
    )?.[1];

    return name && DEPENDENCIES.includes(name) ? name : undefined;
};

if (!isSupportedNode()) {
    process.stderr.write(
        `\n  ✖ format-tailwind needs Node.js ${MINIMUM_NODE.join(".")} or newer (found ${process.versions.node}).\n\n`,
    );
    process.exitCode = 2;
} else {
    try {
        const { main } = await import("./lib/main.mjs");
        const code = await main(process.argv.slice(2));

        process.exitCode = code;

        // Exit promptly even if a third-party plugin left a handle open, but
        // give buffered output a moment to flush first.
        setTimeout(() => process.exit(code), 1500).unref();
    } catch (error) {
        const dependency = missingDependency(error);

        process.stderr.write(
            dependency
                ? `\n  ✖ The "${dependency}" package is not installed.\n    Run \`pnpm install\` at the repository root, then try again.\n\n`
                : `\n  ✖ format-tailwind failed to start: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n\n`,
        );
        process.exitCode = 2;
    }
}
