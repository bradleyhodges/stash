import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const requireFromNextra = createRequire(require.resolve("nextra"));
const requireFromShiki = createRequire(
  requireFromNextra.resolve("@shikijs/twoslash"),
);

test("Nextra's resolved Twoslash compiler can analyse a TypeScript code block", async () => {
  const { createTwoslasher } = await import(
    pathToFileURL(requireFromShiki.resolve("twoslash")).href
  );
  const twoslasher = createTwoslasher();
  try {
    const result = twoslasher("const message: string = 'hello'", "ts");
    assert.deepEqual(result.errors, []);
    assert.ok(
      result.nodes.some(
        (node) => node.type === "query" || node.type === "hover",
      ),
    );
  } finally {
    twoslasher.getCacheMap().clear();
  }
});
