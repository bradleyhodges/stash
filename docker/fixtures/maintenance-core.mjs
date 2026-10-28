import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const [mode, webPort, writes] = process.argv.slice(2);

process.on("SIGTERM", () => process.exit(0));
const pending = new Map();
process.on("message", (message) => {
    if (message.type === "stash:maintenance-result")
        pending.get(message.id)?.(message);
});
async function command(action) {
    const id = randomUUID();
    const result = new Promise((resolve) => pending.set(id, resolve));
    process.send({
        type: "stash:maintenance",
        version: 1,
        id,
        token: "fixture-snapshot",
        action,
    });
    const response = await result;
    pending.delete(id);
    return response;
}
for (let attempt = 0; attempt < 100; attempt++) {
    try {
        if (
            (await fetch(`http://127.0.0.1:${webPort}`)).ok &&
            (await readFile(writes)).length
        )
            break;
    } catch {
        /* Wait for the synthetic web process and writer. */
    }
    await delay(20);
}
if (mode === "cancel-pause") {
    const pause = command("pause"),
        resume = command("resume");
    assert.equal((await pause).state, "paused");
    assert.equal((await resume).state, "running");
} else {
    assert.equal((await command("pause")).state, "paused");
    const before = await readFile(writes);
    await delay(80);
    assert.deepEqual(
        await readFile(writes),
        before,
        "A descendant kept writing after paused acknowledgment",
    );
    if (mode === "shutdown-paused" || mode === "lease-expiry") {
        process.send({ fixture: mode });
        await new Promise(() => {});
    }
    const resume = await command("resume");
    if (mode === "restart-fails") {
        assert.equal(resume.ok, false);
        await new Promise(() => {});
    }
    assert.equal(resume.state, "running");
}
assert.equal((await fetch(`http://127.0.0.1:${webPort}`)).status, 200);
process.send({ fixture: "done" });
