// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const SERVER_WORKSPACE_ENTRIES = new Set([
    "components/income/index.tsx",
    "components/wealth/accounts/index.tsx",
    "components/wealth/payees/index.tsx",
    "components/wealth/records/index.tsx",
]);

const app = fileURLToPath(new URL("../../app", import.meta.url));
const components = join(app, "components");

function sourceFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const path = join(directory, entry.name);

        return entry.isDirectory()
            ? sourceFiles(path)
            : /\.[jt]sx?$/.test(entry.name)
              ? [path]
              : [];
    });
}

const sources = new Map(
    sourceFiles(app).map((path) => [path, readFileSync(path, "utf8")]),
);
const label = (path: string) => relative(app, path).replaceAll("\\", "/");
const clientDirective = /^\s*["']use client["'];/;

/** Cover the repository's static imports/re-exports and literal dynamic imports. */
function runtimeImports(source: string): string[] {
    const imports: string[] = [];
    const declarations =
        /^\s*(?:import|export)\s+(?!type\b)([\w\s{},*$]+?)\s+from\s+["']([^"']+)["']/gm;
    for (const match of source.matchAll(declarations)) {
        const clause = match[1].trim();
        if (clause.startsWith("{") && clause.endsWith("}")) {
            const names = clause
                .slice(1, -1)
                .split(",")
                .map((name) => name.trim())
                .filter(Boolean);
            if (names.every((name) => name.startsWith("type "))) continue;
        }
        imports.push(match[2]);
    }
    for (const match of source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g))
        imports.push(match[1]);

    return imports;
}

function localDependency(from: string, specifier: string): string | undefined {
    const base = specifier.startsWith("@/app/")
        ? resolve(app, specifier.slice(6))
        : specifier.startsWith(".")
          ? resolve(dirname(from), specifier)
          : undefined;

    return (
        base &&
        [
            base,
            `${base}.tsx`,
            `${base}.ts`,
            join(base, "index.tsx"),
            join(base, "index.ts"),
        ].find((path) => sources.has(path))
    );
}

const graph = new Map(
    [...sources].map(([path, source]) => [
        path,
        runtimeImports(source).flatMap((specifier) => {
            const dependency = localDependency(path, specifier);

            return dependency ? [dependency] : [];
        }),
    ]),
);

describe("component architecture", () => {
    it("does not create accidental routes or boundaries inside the component tree", () => {
        const reservedFile =
            /(?:^|\/)(?:page|layout|template|loading|error|global-error|not-found|default|route)\.[jt]sx?$/;
        expect(
            [...sources.keys()]
                .filter((path) => path.startsWith(components))
                .map(label)
                .filter((path) => reservedFile.test(path)),
        ).toEqual([]);
    });

    it("keeps route metadata and page composition on the server", () => {
        const routes = [...sources].filter(
            ([path]) =>
                label(path).startsWith("(routes)/") &&
                path.endsWith("page.tsx"),
        );
        expect(routes.length).toBeGreaterThan(0);
        expect(
            routes
                .filter(([, source]) => clientDirective.test(source))
                .map(([path]) => label(path)),
        ).toEqual([]);
    });

    it("does not pull server page shells or Workspace into a transitive client import graph", () => {
        const serverShell = (path: string): boolean => {
            if (!path.startsWith(components)) return false;

            const componentPath = label(path);
            return (
                SERVER_WORKSPACE_ENTRIES.has(componentPath) ||
                /(?:^|\/)(?:[^/]+-page|page|workspace)\.tsx$/.test(
                    componentPath,
                )
            );
        };
        const violations = new Set<string>();
        for (const [entry, source] of sources) {
            if (!clientDirective.test(source)) continue;
            const visited = new Set<string>();
            const visit = (path: string, ancestry: string[]) => {
                if (visited.has(path)) return;
                visited.add(path);
                if (serverShell(path))
                    violations.add([...ancestry, path].map(label).join(" -> "));
                for (const dependency of graph.get(path) ?? [])
                    visit(dependency, [...ancestry, path]);
            };
            visit(entry, []);
        }
        expect([...violations]).toEqual([]);
    });

    it("keeps feature components free of runtime import cycles", () => {
        const complete = new Set<string>();
        const active: string[] = [];
        const cycles = new Set<string>();
        const visit = (path: string) => {
            const position = active.indexOf(path);
            if (position >= 0) {
                cycles.add(
                    [...active.slice(position), path].map(label).join(" -> "),
                );

                return;
            }
            if (complete.has(path)) return;
            active.push(path);
            for (const dependency of graph.get(path) ?? []) {
                if (dependency.startsWith(components)) visit(dependency);
            }
            active.pop();
            complete.add(path);
        };
        for (const path of sources.keys())
            if (path.startsWith(components)) visit(path);
        expect([...cycles]).toEqual([]);
    });

    it("recognises runtime edges without treating type references as client dependencies", () => {
        expect(
            runtimeImports(`import type { Page } from "./page";
import { type Props } from "./types";
import { type Props, Client } from "./client";
export { Panel } from "./panel";
const Chart = dynamic(() => import("./chart"));`),
        ).toEqual(["./client", "./panel", "./chart"]);
    });
});
