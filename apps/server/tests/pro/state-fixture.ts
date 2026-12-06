import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { createEncryption } from "@repo/crypto/encryption";

import type { ProState } from "../../src/services/pro/state.js";

/** Stable fixture key for restart and child-process tests. */
export const proFixtureKey = (): string => "38".repeat(32);

/** Decode the fixture's on-disk state and verify that it is a purpose-bound v2 envelope. */
export const readProFixtureState = async (
    directory: string,
): Promise<ProState> => {
    const raw = await readFile(join(directory, "pro", "state.json"), "utf8");
    const envelope = JSON.parse(raw);
    assert.equal(typeof envelope, "string");
    assert.equal(envelope.slice(0, 3), "v2.");
    const { purpose, value } = JSON.parse(
        createEncryption(proFixtureKey()).decrypt(envelope),
    );
    assert.equal(purpose, "stash:pro:activation-state");

    return value;
};
