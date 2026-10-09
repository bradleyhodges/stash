import assert from "node:assert/strict";
import test from "node:test";
import { normalizeComponentImports } from "./normalize-imports.mjs";

test("upstream updates preserve nested haptic extensions without changing other imports", () => {
    const source = `import { Button } from "@repo/design-system/components/ui/button";
import { Other } from "@repo/design-system/components/ui/other";
export { buttonVariants } from '@repo/design-system/components/ui/button';
const label = "@repo/design-system/components/ui/button";`;
    const wrappers = new Set(["button"]);
    const result = normalizeComponentImports(source, wrappers);
    assert.match(result, /from "@repo\/design-system\/components\/button"/);
    assert.match(result, /from '@repo\/design-system\/components\/button'/);
    assert.match(result, /ui\/other/);
    assert.match(
        result,
        /const label = "@repo\/design-system\/components\/ui\/button"/,
    );
    assert.equal(normalizeComponentImports(result, wrappers), result);
});
