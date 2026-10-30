import { afterEach, expect, it, vi } from "vitest";

const databaseReady = vi.hoisted(() => vi.fn());
vi.mock("@repo/database/health", () => ({ databaseReady }));
const { GET } = await import(
    "../../app/(routes)/(unauthenticated)/health/route"
);

afterEach(() => vi.restoreAllMocks());

it("checks the real database adapter without depending on an inline URL or session", async () => {
    databaseReady.mockResolvedValue(undefined);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("OK");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
});

it("reports unavailable without leaking database details in the response or log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    databaseReady.mockRejectedValue(
        new Error("postgres://owner:private-secret@database/stash"),
    );
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("Service Unavailable");
    expect(log).toHaveBeenCalledWith(
        JSON.stringify({ level: "warn", event: "web_database_unavailable" }),
    );
});
