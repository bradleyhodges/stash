import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { JobsPanel } from "@/app/components/settings/application/jobs/jobs-panel";

vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "job-csrf" }),
}));
vi.mock("@repo/design-system/components/time", () => ({
    Timestamp: ({ value }: { value: string }) => <time>{value}</time>,
}));

const runId = "01JAAAAAAAAAAAAAAAAAAAAAAA";
const job = {
    id: "notifications",
    label: "Notifications",
    description: "Deliver pending notifications.",
    enabled: true,
    schedule: "*/5 * * * *",
    timezone: "UTC",
    version: 1,
    next_run_at: "2026-10-28T10:00:00Z",
    updated_at: "2026-10-28T09:00:00Z",
    timeoutMs: 60_000,
};
const run = {
    id: runId,
    job_id: job.id,
    trigger: "manual",
    status: "running",
    requested_at: "2026-10-28T09:00:00Z",
    started_at: "2026-10-28T09:00:01Z",
    finished_at: null,
    scheduled_for: null,
    counts: {},
    error_code: null,
    cancel_requested_at: null,
};
const page = { schedules: [job], runs: [run], nextCursor: null };
const response = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), { status });
let root: Root | undefined;
let client: QueryClient;
let container: HTMLDivElement;
afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    client?.clear();
    container?.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});
async function render() {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    client = new QueryClient({
        defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
        },
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root?.render(
            <QueryClientProvider client={client}>
                <JobsPanel />
            </QueryClientProvider>,
        ),
    );
}
function button(label: string) {
    const item = [...document.querySelectorAll("button")].find(
        (node) => node.textContent?.trim() === label,
    );
    expect(item, `button ${label}`).toBeTruthy();
    return item as HTMLButtonElement;
}
async function click(label: string) {
    await act(async () => button(label).click());
}
async function loaded() {
    await act(async () => {
        await vi.waitFor(() =>
            expect(container.textContent).toContain(
                "Deliver pending notifications.",
            ),
        );
    });
}
async function input(name: string, value: string) {
    const node = document.querySelector<HTMLInputElement>(
        `input[name="${name}"]`,
    );
    expect(node).toBeTruthy();
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(node, value);
        node?.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

it("queues a manual run through the CSRF command boundary and safely retries a lost response", async () => {
    const request = vi.fn(async (_url: string, options?: RequestInit) => {
        if (options?.method === "POST")
            throw new TypeError("secret provider payload");
        return response(page);
    });
    vi.stubGlobal("fetch", request);
    await render();
    await loaded();
    await click("Run now");
    expect(container.textContent).not.toContain("secret provider payload");
    expect(container.textContent).toContain("could not confirm");
    const first = request.mock.calls.find(
        ([, options]) => options?.method === "POST",
    );
    expect(first?.[0]).toBe("/_core/admin/jobs/commands");
    expect(first?.[1]?.headers).toMatchObject({
        "x-portal-csrf-token": "job-csrf",
    });
    request.mockImplementation(async (_url, options) =>
        response(options?.method === "POST" ? { runId } : page),
    );
    await click("Retry command");
    const posts = request.mock.calls.filter(
        ([, options]) => options?.method === "POST",
    );
    expect(posts).toHaveLength(2);
    expect(posts[0][1]?.body).toBe(posts[1][1]?.body);
    expect(JSON.parse(String(posts[0][1]?.body))).toMatchObject({
        action: "run",
        jobId: job.id,
    });
    expect(container.textContent).toContain("Run queued");
});

it("keeps a schedule draft across remote changes and saves only after reviewing the latest version", async () => {
    let current = page;
    const request = vi.fn(async (_url: string, options?: RequestInit) =>
        response(options?.method === "POST" ? {} : current),
    );
    vi.stubGlobal("fetch", request);
    await render();
    await loaded();
    await click("Edit schedule");
    await input("schedule", "0 9 * * *");
    current = {
        ...page,
        schedules: [{ ...job, version: 2, timezone: "Australia/Perth" }],
    };
    await act(async () => {
        await client.invalidateQueries({ queryKey: ["application-jobs"] });
    });
    await act(async () => {
        await vi.waitFor(() =>
            expect(button("Save schedule").disabled).toBe(true),
        );
    });
    expect(
        document.querySelector<HTMLInputElement>('input[name="schedule"]')
            ?.value,
    ).toBe("0 9 * * *");
    await click("Reload and keep draft");
    expect(
        document.querySelector<HTMLInputElement>('input[name="timezone"]')
            ?.value,
    ).toBe("Australia/Perth");
    await click("Save schedule");
    const post = request.mock.calls.find(
        ([, options]) => options?.method === "POST",
    );
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
        action: "configure",
        jobId: job.id,
        version: 2,
        enabled: true,
        schedule: "0 9 * * *",
        timezone: "Australia/Perth",
    });
});

it("removes sensitive history and drafts immediately after administrator access is revoked", async () => {
    let forbidden = false;
    vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
            forbidden
                ? response({ error: "Administrator access required" }, 403)
                : response(page),
        ),
    );
    await render();
    await loaded();
    await click("Edit schedule");
    await input("schedule", "0 9 * * *");
    client.setQueryData(["application-jobs", "older"], page);
    forbidden = true;
    await act(async () => {
        await client.invalidateQueries({ queryKey: ["application-jobs"] });
    });
    await act(async () => {
        await vi.waitFor(() =>
            expect(document.body.textContent).toContain(
                "administrator access is no longer available",
            ),
        );
    });
    expect(document.querySelector('input[name="schedule"]')).toBeNull();
    expect(container.textContent).not.toContain(
        "Deliver pending notifications.",
    );
    expect(client.getQueryData(["application-jobs", "older"])).toBeUndefined();
});

it("paginates bounded history without repeating live records and cancels only active runs", async () => {
    const older = {
        ...run,
        id: "01J999999999999999999999999",
        status: "failed",
        error_code: "unknown-secret",
        counts: { failed: 2, token: 123 },
    };
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (options?.method === "POST") return response({ runId });
        return response(
            url.includes("cursor=")
                ? { schedules: [job], runs: [older], nextCursor: null }
                : { ...page, nextCursor: runId },
        );
    });
    vi.stubGlobal("fetch", request);
    await render();
    await loaded();
    await click("Cancel run");
    const post = request.mock.calls.find(
        ([, options]) => options?.method === "POST",
    );
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
        action: "cancel",
        runId,
    });
    await click("Older runs");
    await act(async () => {
        await vi.waitFor(() =>
            expect(container.textContent).toContain("2 failed"),
        );
    });
    expect(
        request.mock.calls.some(
            ([url]) => url === `/_core/admin/jobs?limit=25&cursor=${runId}`,
        ),
    ).toBe(true);
    expect(container.textContent).not.toContain("unknown-secret");
    expect(container.textContent).not.toContain("token");
    expect(button("Older runs").disabled).toBe(true);
    expect(
        [...container.querySelectorAll("button")].some(
            (node) => node.textContent === "Cancel run",
        ),
    ).toBe(false);
    await click("Newer runs");
    expect(container.textContent).toContain("Running");
});

it("shows loading, a safe error with retry, and distinct empty states", async () => {
    let settle: ((value: Response) => void) | undefined;
    const request = vi.fn(
        () =>
            new Promise<Response>((resolve) => {
                settle = resolve;
            }),
    );
    vi.stubGlobal("fetch", request);
    await render();
    expect(container.textContent).toContain("Loading jobs");
    await act(async () =>
        settle?.(response({ error: "internal-secret" }, 503)),
    );
    await act(async () => {
        await vi.waitFor(() =>
            expect(container.textContent).toContain("Jobs could not be loaded"),
        );
    });
    expect(container.textContent).not.toContain("internal-secret");
    request.mockImplementation(async () =>
        response({ schedules: [], runs: [], nextCursor: null }),
    );
    await click("Try again");
    await act(async () => {
        await vi.waitFor(() =>
            expect(container.textContent).toContain("No jobs are registered"),
        );
    });
    expect(container.textContent).toContain("No runs recorded yet");
});

it("validates cron fields and timezone before submitting, and saves the enabled switch independently", async () => {
    const request = vi.fn(async (_url: string, options?: RequestInit) =>
        response(options?.method === "POST" ? {} : page),
    );
    vi.stubGlobal("fetch", request);
    await render();
    await loaded();
    await click("Edit schedule");
    await input("schedule", "* * * *");
    await input("timezone", "Not/AZone");
    await click("Save schedule");
    expect(document.body.textContent).toContain("Enter five fields");
    expect(document.body.textContent).toContain("Enter a valid timezone");
    expect(
        request.mock.calls.filter(([, options]) => options?.method === "POST"),
    ).toHaveLength(0);
    await input("schedule", job.schedule);
    await input("timezone", "UTC");
    const enabled =
        document.querySelector<HTMLButtonElement>('[role="checkbox"]');
    expect(enabled).toBeTruthy();
    await act(async () => enabled?.click());
    await click("Save schedule");
    const post = request.mock.calls.find(
        ([, options]) => options?.method === "POST",
    );
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
        action: "configure",
        jobId: job.id,
        version: 1,
        enabled: false,
        schedule: job.schedule,
        timezone: "UTC",
    });
});

it("blocks an obsolete schedule after a server conflict until it has been reloaded", async () => {
    let current = page;
    const request = vi.fn(async (_url: string, options?: RequestInit) => {
        if (options?.method !== "POST") return response(current);
        current = { ...page, schedules: [{ ...job, version: 2 }] };
        return response({ error: "private raw conflict" }, 409);
    });
    vi.stubGlobal("fetch", request);
    await render();
    await loaded();
    await click("Edit schedule");
    await input("schedule", "0 10 * * *");
    await click("Save schedule");
    expect(button("Save schedule").disabled).toBe(true);
    expect(document.body.textContent).not.toContain("private raw conflict");
    await click("Reload and keep draft");
    expect(
        document.querySelector<HTMLInputElement>('input[name="schedule"]')
            ?.value,
    ).toBe("0 10 * * *");
    expect(button("Save schedule").disabled).toBe(false);
});

it("keeps manual runs available while scheduling is off, and recovers from a queued-run conflict", async () => {
    const off = {
        ...page,
        schedules: [{ ...job, enabled: false }],
        runs: [{ ...run, status: "queued" }],
    };
    const request = vi.fn(async (_url: string, options?: RequestInit) =>
        options?.method === "POST"
            ? response({ error: "Conflict" }, 409)
            : response(off),
    );
    vi.stubGlobal("fetch", request);
    await render();
    await loaded();
    expect(container.textContent).toContain("Schedule off");
    expect(button("Run now").disabled).toBe(false);
    await click("Run now");
    expect(container.textContent).toContain("already has a queued run");
    expect(button("Run now").disabled).toBe(false);
    expect(button("Cancel run").disabled).toBe(false);
});

it("clears protected data on a rejected mutation and after leaving Jobs", async () => {
    const request = vi.fn(async (_url: string, options?: RequestInit) =>
        options?.method === "POST"
            ? response({ error: "Denied" }, 401)
            : response(page),
    );
    vi.stubGlobal("fetch", request);
    await render();
    await loaded();
    await click("Run now");
    expect(container.textContent).toContain(
        "administrator access is no longer available",
    );
    expect(client.getQueryData(["application-jobs", null])).toBeUndefined();
    client.setQueryData(["application-jobs", "older"], page);
    await act(async () => root?.unmount());
    root = undefined;
    expect(client.getQueryData(["application-jobs", "older"])).toBeUndefined();
});

it("routes backup creation and scheduling through Backups while retaining history and cancellation", async () => {
    const backupJob = { ...job, id: "backups", label: "Backups" };
    const request = vi.fn(async (_url: string, options?: RequestInit) =>
        response(
            options?.method === "POST"
                ? { runId }
                : {
                      ...page,
                      schedules: [backupJob],
                      runs: [{ ...run, job_id: "backups" }],
                  },
        ),
    );
    vi.stubGlobal("fetch", request);
    await render();
    await loaded();
    expect(
        container.querySelector('[aria-label="Run Backups now"]'),
    ).toBeNull();
    expect(
        container.querySelector('[aria-label="Edit Backups schedule"]'),
    ).toBeNull();
    const link = [...container.querySelectorAll("a")].find(
        (node) => node.textContent === "Manage backups",
    );
    expect(link?.getAttribute("href")).toBe("/settings/application#backups");
    expect(container.textContent).toContain("Running");
    await click("Cancel run");
    const post = request.mock.calls.find(
        ([, options]) => options?.method === "POST",
    );
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
        action: "cancel",
        runId,
    });
});
