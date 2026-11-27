/**
 * @file Resolves the configured scopes into concrete, on-disk targets and
 * matches command-line selectors against them.
 */

import fs from "node:fs/promises";
import path from "node:path";

import ignore from "ignore";

import { SCOPES } from "../config.mjs";
import {
    isDirectory,
    isFile,
    isInside,
    relativePosix,
    suggest,
    UsageError,
} from "./utils.mjs";

/**
 * @typedef {object} Target
 * @property {string} id            `scope/name`, e.g. `apps/web`.
 * @property {string} scope         Scope key, e.g. `apps`.
 * @property {string} name          Name within the scope, e.g. `web`.
 * @property {string} directory     Absolute target directory.
 * @property {string} relative      Target directory relative to the root.
 * @property {string} scopeDirectory Absolute scope directory.
 * @property {boolean} present      Whether the directory exists.
 * @property {boolean} discovered   Whether the target was auto-discovered.
 * @property {string | undefined} stylesheet Absolute Tailwind stylesheet.
 * @property {string | undefined} problem   Configuration problem, if any.
 */

/**
 * @typedef {object} ScopeEntry
 * @property {string} key           Scope key.
 * @property {string} directory     Absolute scope directory.
 * @property {string} relative      Scope directory relative to the root.
 * @property {boolean} exists       Whether the scope directory exists.
 * @property {Target[]} targets     Configured or discovered targets.
 */

/**
 * @typedef {object} Catalog
 * @property {string} root          Absolute repository root.
 * @property {ScopeEntry[]} scopes  Scopes in execution order.
 * @property {Target[]} targets     Every target, present or not.
 */

/**
 * @typedef {object} Selection
 * @property {Target[]} targets     Present targets to format, in order.
 * @property {Target[]} absent      Configured targets missing on disk.
 * @property {string[]} scopes      Scope keys involved in the selection.
 * @property {boolean} narrowed     `true` when the developer limited scope.
 * @property {string[]} notices     Informational messages for the header.
 */

/**
 * @typedef {object} FileSelection
 * @property {Selection} selection
 * @property {string[]} files
 * @property {Map<Target, string[]>} filesByTarget
 */

/**
 * Discover targets inside an auto-discovered scope (e.g. `workers/`).
 *
 * A directory qualifies when it is a real directory (not a link), is not
 * hidden or `node_modules`, is not ignored by the scope's `.gitignore`, and
 * contains at least one marker file such as `package.json`.
 *
 * @param {string} scopeDirectory - Absolute scope directory.
 * @param {readonly string[]} markers - Files that identify a target.
 * @returns {Promise<string[]>} Sorted target names.
 */
export const discoverTargets = async (scopeDirectory, markers) => {
    const entries = await fs.readdir(scopeDirectory, { withFileTypes: true });
    const matcher = ignore();

    // Honour the scope's .gitignore so ignored scratch folders are skipped.
    try {
        matcher.add(
            await fs.readFile(path.join(scopeDirectory, ".gitignore"), "utf8"),
        );
    } catch {
        // No .gitignore is perfectly normal.
    }

    const candidates = entries.filter(
        (entry) =>
            entry.isDirectory() &&
            !entry.isSymbolicLink() &&
            !entry.name.startsWith(".") &&
            entry.name !== "node_modules" &&
            !matcher.ignores(`${entry.name}/`),
    );

    // Check markers concurrently; a directory without one is not a target.
    const qualified = await Promise.all(
        candidates.map(async (entry) => {
            const directory = path.join(scopeDirectory, entry.name);

            for (const marker of markers)
                if (await isFile(path.join(directory, marker)))
                    return entry.name;

            return undefined;
        }),
    );

    return qualified
        .filter((name) => name !== undefined)
        .sort((a, b) => a.localeCompare(b));
};

/**
 * Build a {@link Target} record.
 *
 * @param {object} input
 * @param {string} input.root - Repository root.
 * @param {string} input.scope - Scope key.
 * @param {string} input.scopeDirectory - Absolute scope directory.
 * @param {string} input.name - Target name within the scope.
 * @param {string | undefined} input.stylesheet - Root-relative stylesheet.
 * @param {boolean} input.discovered - Whether it was auto-discovered.
 * @returns {Promise<Target>} The target.
 */
const createTarget = async ({
    root,
    scope,
    scopeDirectory,
    name,
    stylesheet,
    discovered,
}) => {
    const directory = path.join(scopeDirectory, ...name.split("/"));
    const present = await isDirectory(directory);
    const stylesheetPath = stylesheet
        ? path.join(root, ...stylesheet.split("/"))
        : undefined;

    // A stylesheet that does not exist would make every file fail; report
    // it once, up front, instead.
    const problem =
        present && stylesheetPath && !(await isFile(stylesheetPath))
            ? `Tailwind stylesheet ${stylesheet} does not exist. Update scripts/format-tailwind/config.mjs.`
            : undefined;

    return {
        id: `${scope}/${name}`,
        scope,
        name,
        directory,
        relative: relativePosix(root, directory),
        scopeDirectory,
        present,
        discovered,
        stylesheet: stylesheetPath,
        problem,
    };
};

/**
 * Resolve every configured scope into targets.
 *
 * @param {string} root - Absolute repository root.
 * @param {Readonly<Record<string, import("../config.mjs").ScopeDefinition>>} [scopes]
 *        Scope definitions (defaults to `config.mjs`).
 * @returns {Promise<Catalog>} The resolved catalog.
 */
export const resolveCatalog = async (root, scopes = SCOPES) => {
    const entries = await Promise.all(
        Object.entries(scopes).map(async ([key, definition]) => {
            const directory = path.join(
                root,
                ...definition.directory.split("/"),
            );
            const exists = await isDirectory(directory);

            // Explicit targets are reported even when absent, so developers
            // can see why they were skipped.
            const explicit = (definition.targets ?? []).map((target) =>
                createTarget({
                    root,
                    scope: key,
                    scopeDirectory: directory,
                    name: target.name.replace(/^\/+|\/+$/g, ""),
                    stylesheet: target.stylesheet,
                    discovered: false,
                }),
            );

            const discoveredNames =
                exists && definition.discover
                    ? await discoverTargets(
                          directory,
                          definition.discover.markers,
                      )
                    : [];

            const discovered = discoveredNames.map((name) =>
                createTarget({
                    root,
                    scope: key,
                    scopeDirectory: directory,
                    name,
                    stylesheet: undefined,
                    discovered: true,
                }),
            );

            return {
                key,
                directory,
                relative: relativePosix(root, directory),
                exists,
                targets: await Promise.all([...explicit, ...discovered]),
            };
        }),
    );

    return {
        root,
        scopes: entries,
        targets: entries.flatMap((entry) => entry.targets),
    };
};

/**
 * Resolve explicit files and associate each one with its most specific
 * configured Tailwind target. Files outside those targets are still returned
 * so the Biome phase can format them.
 *
 * @param {Catalog} catalog - Resolved target catalog.
 * @param {readonly string[]} filePaths - Absolute or root-relative paths.
 * @returns {FileSelection} Selected targets and their explicit files.
 * @throws {UsageError} When a path escapes the repository.
 */
export const resolveFileSelection = (catalog, filePaths) => {
    const files = [
        ...new Set(filePaths.map((file) => path.resolve(catalog.root, file))),
    ];
    const outside = files.find((file) => !isInside(catalog.root, file));

    if (outside)
        throw new UsageError(`File "${outside}" is outside the repository.`, {
            hint: "Pass files from the current workspace only.",
        });

    /** @type {Map<Target, string[]>} */
    const filesByTarget = new Map();

    for (const file of files) {
        const target = catalog.targets
            .filter(
                (candidate) =>
                    candidate.present && isInside(candidate.directory, file),
            )
            .sort(
                (left, right) => right.directory.length - left.directory.length,
            )[0];

        if (!target) continue;

        filesByTarget.set(target, [...(filesByTarget.get(target) ?? []), file]);
    }

    const targets = catalog.targets.filter((target) =>
        filesByTarget.has(target),
    );
    const scopes = [...new Set(targets.map((target) => target.scope))];
    const selection = {
        targets,
        absent: [],
        scopes,
        narrowed: true,
        notices: [],
    };

    return { selection, files, filesByTarget };
};

/**
 * Resolve a single non-scope selector to a target.
 *
 * @param {Catalog} catalog - Resolved catalog.
 * @param {string} selector - Normalised selector.
 * @returns {Target} The matching target.
 * @throws {UsageError} When nothing (or more than one thing) matches.
 */
const resolveTargetSelector = (catalog, selector) => {
    const exact = catalog.targets.find(
        (target) => target.id === selector || target.relative === selector,
    );

    if (exact) return exact;

    // Accept a bare name such as `web` when it identifies exactly one target.
    const byName = catalog.targets.filter((target) => target.name === selector);

    if (byName.length === 1 && byName[0]) return byName[0];

    if (byName.length > 1)
        throw new UsageError(`"${selector}" matches more than one target.`, {
            hint: `Be specific: ${byName.map((target) => target.id).join(", ")}.`,
        });

    const candidates = [
        ...catalog.scopes.map((scope) => scope.key),
        ...catalog.targets.map((target) => target.id),
    ];
    const suggestions = suggest(selector, candidates);

    throw new UsageError(`Unknown scope or target "${selector}".`, {
        hint: suggestions.length
            ? `Did you mean ${suggestions.map((value) => `"${value}"`).join(" or ")}? Run with --list to see every target.`
            : "Run with --list to see every scope and target.",
    });
};

/**
 * Match command-line selectors against the catalog.
 *
 * With no selectors (or `all`) every present target is selected. A scope
 * selects all of its present targets. A target selector must name a target
 * that exists; asking for an absent one is an error rather than a silent
 * no-op.
 *
 * @param {Catalog} catalog - Resolved catalog.
 * @param {readonly string[]} selectors - Normalised selectors.
 * @returns {Selection} Targets to format plus context for reporting.
 * @throws {UsageError} For unknown, ambiguous, or absent selections.
 */
export const resolveSelection = (catalog, selectors) => {
    const everything = selectors.length === 0 || selectors.includes("all");
    const scopeKeys = new Set(catalog.scopes.map((scope) => scope.key));

    /** @type {Set<Target>} */
    const chosen = new Set();

    /** @type {Set<string>} */
    const requestedScopes = new Set();

    /** @type {string[]} */
    const notices = [];

    if (everything) {
        for (const key of scopeKeys) requestedScopes.add(key);
    } else {
        for (const selector of selectors) {
            if (scopeKeys.has(selector)) {
                requestedScopes.add(selector);
                continue;
            }

            const target = resolveTargetSelector(catalog, selector);

            if (!target.present)
                throw new UsageError(
                    `${target.id} is configured but is not present in this checkout.`,
                    {
                        hint: "Clone it, or remove it from scripts/format-tailwind/config.mjs.",
                    },
                );

            chosen.add(target);
        }
    }

    // Expand requested scopes into their present targets.
    /** @type {Target[]} */
    const absent = [];

    for (const scope of catalog.scopes) {
        if (!requestedScopes.has(scope.key)) continue;

        if (!scope.exists) {
            notices.push(
                `${scope.relative}/ is not present in this checkout; skipping the ${scope.key} scope.`,
            );
            continue;
        }

        const present = scope.targets.filter((target) => target.present);

        for (const target of scope.targets)
            if (!target.present) absent.push(target);

        if (!present.length)
            notices.push(
                `No ${scope.key} targets were found in ${scope.relative}/.`,
            );

        for (const target of present) chosen.add(target);
    }

    for (const target of absent)
        notices.push(
            `Skipping ${target.id}: ${target.relative} is not present in this checkout.`,
        );

    // Preserve catalog order regardless of the order selectors were typed.
    const targets = catalog.targets.filter((target) => chosen.has(target));
    const scopes = [...new Set(targets.map((target) => target.scope))];

    // "Narrowed" means the developer asked for less than everything, which
    // also limits Biome to the selected directories.
    const narrowed =
        !everything &&
        !catalog.scopes.every((scope) => requestedScopes.has(scope.key));

    if (!targets.length && !everything)
        throw new UsageError(
            "Nothing to format: the selection matched no targets that exist in this checkout.",
            {
                hint: "Run with --list to see what is available.",
            },
        );

    return { targets, absent, scopes, narrowed, notices };
};
