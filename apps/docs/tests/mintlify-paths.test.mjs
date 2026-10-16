import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const fromMint = createRequire(require.resolve("mint"));
const fromCli = createRequire(fromMint.resolve("@mintlify/cli"));
const { MdxPath } = await import(
    new URL("./graph.js", pathToFileURL(fromCli.resolve("@mintlify/link-rot")))
        .href
);

test("Mintlify resolves nested URL paths against native filesystem paths", () => {
    const page = join("features", "budgeting", "priorities.mdx");
    const link = new MdxPath("/features/budgeting/priorities");
    assert.ok(link.getResolvedFiles([page], process.cwd()).includes(page));
    assert.deepEqual(
        new MdxPath("/features/budgeting/missing").getResolvedFiles(
            [page],
            process.cwd(),
        ),
        [],
    );
});
