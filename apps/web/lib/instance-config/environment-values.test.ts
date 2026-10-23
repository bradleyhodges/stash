import { afterEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => {
    throw new Error("Unrelated application environment validation failed");
});

afterEach(() => vi.unstubAllEnvs());

it("reads directory overrides without validating unrelated application settings", async () => {
    vi.stubEnv("STASH_STORAGE_DIR", "/runtime/storage");
    vi.stubEnv("STASH_LOGS_DIR", "/runtime/logs");
    vi.stubEnv("STASH_PRO_PRODUCT_KEY", "short-key");
    const { instanceEnvironment } = await import("./environment");
    expect(instanceEnvironment()).toEqual({
        storageDirectory: "/runtime/storage",
        logsDirectory: "/runtime/logs",
    });
});

it("uses directory defaults when no overrides are configured", async () => {
    vi.stubEnv("STASH_STORAGE_DIR", undefined);
    vi.stubEnv("STASH_LOGS_DIR", undefined);
    const { instanceEnvironment } = await import("./environment");
    expect(instanceEnvironment()).toEqual({
        storageDirectory: "/storage",
        logsDirectory: "/logs",
    });
});
