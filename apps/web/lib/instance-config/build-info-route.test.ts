import fs from "node:fs/promises";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ actor: vi.fn(), report: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.actor,
    reportWealthFailure: mocks.report,
}));

const metadata = {
    version: "1.2.3",
    tag: "stable",
    commit: "abcdef1",
    buildDate: "2026-11-27",
};

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    for (const key of [
        "APP_VERSION",
        "APP_TAG",
        "APP_COMMIT",
        "APP_BUILD_DATE",
    ])
        vi.stubEnv(key, undefined);
    vi.stubEnv("DOCKER", "true");
    mocks.actor.mockResolvedValue("account");
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

it("serves the metadata supplied by the image without opening a file", async () => {
    vi.stubEnv("APP_VERSION", metadata.version);
    vi.stubEnv("APP_TAG", metadata.tag);
    vi.stubEnv("APP_COMMIT", metadata.commit);
    vi.stubEnv("APP_BUILD_DATE", metadata.buildDate);
    vi.stubEnv("DOCKER", undefined);
    const { GET } = await import("../../app/api/build-info/route");
    const read = vi.spyOn(fs, "readFile");

    const response = await GET();
    expect(await response.json()).toEqual(metadata);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(read).not.toHaveBeenCalled();
});

it("retries a failed manifest, shares concurrent reads and authenticates every request", async () => {
    const { GET } = await import("../../app/api/build-info/route");
    const read = vi
        .spyOn(fs, "readFile")
        .mockRejectedValueOnce(new Error("temporarily unavailable"))
        .mockResolvedValue(
            JSON.stringify({ ...metadata, internal: "ignored" }),
        );

    expect((await GET()).status).toBe(503);
    expect(mocks.report).toHaveBeenCalledWith("build_info", expect.any(Error));
    const responses = await Promise.all([GET(), GET()]);
    for (const response of responses)
        expect(await response.json()).toEqual(metadata);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledWith("/app/.build-info.json", "utf8");

    const { WealthAccessError } = await import("../wealth/security");
    mocks.actor.mockRejectedValueOnce(new WealthAccessError("Sign in", 401));
    expect((await GET()).status).toBe(401);
    expect(mocks.actor).toHaveBeenCalledTimes(4);
    expect(read).toHaveBeenCalledTimes(2);
});

it("rejects malformed manifest values and can read a corrected manifest", async () => {
    const { GET } = await import("../../app/api/build-info/route");
    vi.spyOn(fs, "readFile")
        .mockResolvedValueOnce(JSON.stringify({ ...metadata, version: 123 }))
        .mockResolvedValueOnce(JSON.stringify(metadata));

    expect((await GET()).status).toBe(503);
    expect(await (await GET()).json()).toEqual(metadata);
});
