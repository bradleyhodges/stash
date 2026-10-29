import crypto from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { verifyPassword } from "../../../../packages/auth/crypto";

const password = "correct horse battery staple 🔒";
const salt = "00112233445566778899aabbccddeeff";
const digest = crypto.scryptSync(password, salt, 64).toString("hex");
const storedHash = `${salt}:${digest}`;

afterEach(() => vi.restoreAllMocks());

describe("password verification", () => {
    it("rejects extra hash fields instead of accepting a valid prefix", async () => {
        await expect(
            verifyPassword(password, `${storedHash}:extra`),
        ).resolves.toBe(false);
    });

    it("retains the existing scrypt format and rejects incorrect passwords", async () => {
        await expect(verifyPassword(password, storedHash)).resolves.toBe(true);
        await expect(
            verifyPassword("incorrect password", storedHash),
        ).resolves.toBe(false);
        await expect(
            verifyPassword(password, `${salt}:${digest.toUpperCase()}`),
        ).resolves.toBe(true);
    });

    it("retains nonempty legacy salt strings", async () => {
        const legacySalt = "legacy-salt";
        const legacyDigest = crypto
            .scryptSync(password, legacySalt, 64)
            .toString("hex");
        await expect(
            verifyPassword(password, `${legacySalt}:${legacyDigest}`),
        ).resolves.toBe(true);
    });

    it.each([
        "",
        salt,
        `${salt}:`,
        `:${digest}`,
        `${salt}:${digest.slice(2)}`,
        `${salt}:${digest.slice(1)}`,
        `${salt}:${digest}00`,
        `${salt}:${digest}g`,
        `${salt}:${digest}\n`,
        `${salt}:${"z".repeat(128)}`,
    ])("fails closed for malformed stored hash %j", async (value) => {
        await expect(verifyPassword(password, value)).resolves.toBe(false);
    });

    it("rejects crypto failures without throwing from the callback", async () => {
        const failure = new Error("scrypt unavailable");
        vi.spyOn(crypto, "scrypt").mockImplementationOnce((...args) => {
            const callback = args[args.length - 1];
            if (typeof callback !== "function")
                throw new Error("Missing callback");
            queueMicrotask(() => callback(failure, Buffer.alloc(0)));
        });
        await expect(verifyPassword(password, storedHash)).rejects.toBe(
            failure,
        );
    });
});
