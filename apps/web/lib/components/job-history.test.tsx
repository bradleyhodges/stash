import { TimeZoneProvider } from "@repo/design-system/components/time";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import { RunHistoryTable } from "@/app/components/settings/application/jobs/job-history";
import type { JobRun, JobSchedule } from "@/lib/jobs/model";

const schedule: JobSchedule = {
    id: "notifications",
    label: "Notifications",
    description: "Deliver pending notifications.",
    enabled: true,
    schedule: "*/5 * * * *",
    timezone: "UTC",
    version: 1,
    next_run_at: "2026-12-05T04:00:00Z",
    updated_at: "2026-12-05T03:00:00Z",
    timeoutMs: 60_000,
};

const completedRun: JobRun = {
    id: "completed",
    job_id: schedule.id,
    trigger: "scheduled",
    status: "completed",
    requested_at: "2026-12-05 11:55:00+08",
    started_at: "2026-12-05 11:55:01.123456+08",
    finished_at: "2026-12-05 11:55:12.12345+08",
    scheduled_for: null,
    counts: {},
    error_code: null,
    cancel_requested_at: null,
};

/** Render the real timestamps with Perth as the selected display zone. */
const renderHistory = (runs: JobRun[]): HTMLTemplateElement => {
    const markup = document.createElement("template");
    markup.innerHTML = renderToStaticMarkup(
        <TimeZoneProvider
            initialZone="Australia/Perth"
            accountZone="Australia/Perth"
        >
            <RunHistoryTable
                runs={runs}
                schedules={[schedule]}
                busy={false}
                cancel={vi.fn()}
            />
        </TimeZoneProvider>,
    );

    return markup;
};

afterEach(() => vi.useRealTimers());

it("preserves PostgreSQL offsets at different fractional precisions", () => {
    vi.setSystemTime(new Date("2026-12-05T03:59:00Z"));
    const { content } = renderHistory([completedRun]);
    const started = content.querySelector('[data-slot="started-cell"] time');
    const finished = content.querySelector('[data-slot="finished-cell"] time');
    const duration = content.querySelector('[data-slot="duration-cell"]');

    expect(started?.getAttribute("datetime")).toBe("2026-12-05T03:55:01.123Z");
    expect(finished?.getAttribute("datetime")).toBe("2026-12-05T03:55:12.123Z");
    expect(started?.textContent).toBe("4 minutes ago");
    expect(finished?.textContent).toBe("4 minutes ago");
    expect(duration?.textContent).toBe("11 seconds");
    expect(duration?.querySelector(".text-red-600")).toBeNull();
});

it("orders actual starts across offsets and leaves the start and duration blank for an unstarted run", () => {
    vi.setSystemTime(new Date("2026-12-05T03:59:00Z"));
    const { content } = renderHistory([
        completedRun,
        {
            ...completedRun,
            id: "queued",
            status: "queued",
            requested_at: "2026-12-05 03:58:00+00",
            started_at: null,
            finished_at: null,
        },
        {
            ...completedRun,
            id: "earlier",
            requested_at: "2026-12-05 02:49:00+00",
            started_at: "2026-12-05 02:50:01.123456+00",
            finished_at: "2026-12-05 02:50:12.12345+00",
        },
    ]);
    const starts = [...content.querySelectorAll('[data-slot="started-cell"]')];
    const durations = content.querySelectorAll('[data-slot="duration-cell"]');

    expect(starts.map((cell) => cell.textContent)).toEqual([
        "",
        "4 minutes ago",
        "10:50 am",
    ]);
    expect(durations[0]?.textContent).toBe("");
});
