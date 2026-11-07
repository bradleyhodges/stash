/**
 * Runs Stash's startup-status monitor without depending on Next.js or React.
 *
 * The build embeds this browser entry as a standalone IIFE in the startup HTML.
 * The document must contain the IDs used below; it never hydrates with React.
 */

type StartupTaskId = "connectivity" | "recovery" | "migrations" | "web";
type StartupTaskStatus = "pending" | "active" | "waiting" | "complete";

interface StartupTask {
    id: StartupTaskId;
    status: StartupTaskStatus;
    detail: string | null;
}

interface PendingStartupState {
    kind: "pending";
    maintenance: boolean;
    percent: number;
    elapsedSeconds: number;
    retrySeconds: number | null;
    estimateSeconds: number | null;
    tasks: StartupTask[];
}

type StartupState = { kind: "ready" } | PendingStartupState;

const STATUS_URL = "/_core/startup/status";
const REQUEST_TIMEOUT_MS = 7_000;
const VISIBLE_POLL_MS = 1_000;
const HIDDEN_POLL_MS = 10_000;
const MAX_RETRY_MS = 30_000;

const TASK_IDS: ReadonlySet<string> = new Set<StartupTaskId>([
    "connectivity",
    "recovery",
    "migrations",
    "web",
]);

const TASK_STATUSES: ReadonlySet<string> = new Set<StartupTaskStatus>([
    "pending",
    "active",
    "waiting",
    "complete",
]);

/** Tests whether an unknown value is a non-array object. */
const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/** Accepts finite, non-negative numeric values without coercing strings. */
const asNonNegativeNumber = (value: unknown): number | null =>
    typeof value === "number" && Number.isFinite(value) && value >= 0
        ? value
        : null;

/** Formats a number of seconds for the startup status display. */
const formatDuration = (value: number): string => {
    const seconds = Math.ceil(Math.max(0, value));

    return seconds < 60 ? `${seconds}s` : `${Math.ceil(seconds / 60)} min`;
};

/** Validates the data actually needed by the standalone browser UI. */
const parseStartupState = (value: unknown): StartupState => {
    if (
        !isRecord(value) ||
        typeof value.ready !== "boolean" ||
        typeof value.maintenance !== "boolean"
    ) {
        throw new TypeError("Invalid startup response");
    }

    // A ready response need not contain progress metadata.
    if (value.ready && !value.maintenance) {
        return { kind: "ready" };
    }

    const percent = asNonNegativeNumber(value.percent);
    const elapsedSeconds = asNonNegativeNumber(value.elapsedSeconds);

    if (
        percent === null ||
        elapsedSeconds === null ||
        !Array.isArray(value.tasks)
    ) {
        throw new TypeError("Invalid startup progress data");
    }

    const tasks: StartupTask[] = [];

    for (const item of value.tasks) {
        if (
            !isRecord(item) ||
            typeof item.id !== "string" ||
            !TASK_IDS.has(item.id) ||
            typeof item.status !== "string" ||
            !TASK_STATUSES.has(item.status)
        ) {
            continue;
        }

        tasks.push({
            id: item.id as StartupTaskId,
            status: item.status as StartupTaskStatus,
            detail:
                typeof item.detail === "string"
                    ? item.detail.slice(0, 240)
                    : null,
        });
    }

    return {
        kind: "pending",
        maintenance: value.maintenance,
        percent: Math.min(100, percent),
        elapsedSeconds,
        retrySeconds: asNonNegativeNumber(value.retrySeconds),
        estimateSeconds: asNonNegativeNumber(value.estimateSeconds),
        tasks,
    };
};

/** Starts monitoring when the standalone document has been parsed. */
const initializeStartupMonitor = (): void => {
    const progress = document.querySelector<HTMLProgressElement>("#progress");
    const percent = document.getElementById("percent");
    const estimate = document.getElementById("estimate");
    const elapsed = document.getElementById("elapsed");
    const connection = document.getElementById("connection");
    const announcement = document.getElementById("announcement");

    if (
        !progress ||
        !percent ||
        !estimate ||
        !elapsed ||
        !connection ||
        !announcement
    ) {
        console.error("[Stash startup] Required status elements are missing.");
        return;
    }

    let stopped = false;
    let polling = false;
    let failures = 0;
    let timer: number | undefined;
    let request: AbortController | undefined;

    /** Updates one startup task without parsing HTML from the server. */
    const updateTask = (task: StartupTask): void => {
        const row = document.getElementById(`task-${task.id}`);
        const detail = row?.querySelector("small");

        if (!row || !detail) {
            return;
        }

        row.dataset.status = task.status;
        detail.textContent =
            task.status === "complete"
                ? "Done"
                : task.status === "waiting"
                  ? "Needs attention. Retrying automatically."
                  : (task.detail ??
                    (task.status === "active" ? "In progress" : "Waiting"));
    };

    /** Renders an already validated progress response. */
    const render = (state: PendingStartupState): void => {
        progress.value = state.percent;
        percent.textContent = `${Math.floor(state.percent)}%`;
        elapsed.textContent = `${formatDuration(state.elapsedSeconds)} elapsed`;

        estimate.textContent = state.maintenance
            ? "Maintenance in progress"
            : state.retrySeconds !== null
              ? `Retrying in ${formatDuration(state.retrySeconds)}`
              : state.estimateSeconds === null
                ? "Estimating time remaining…"
                : `About ${formatDuration(state.estimateSeconds)} remaining`;

        for (const task of state.tasks) {
            updateTask(task);
        }

        // Announce phase changes without reading elapsed time every second.
        const activeTask = state.tasks.find(
            (task) => task.status === "active" || task.status === "waiting",
        );
        const activeRow =
            activeTask && document.getElementById(`task-${activeTask.id}`);
        const label = activeRow?.querySelector(
            ".startup-task-copy > span",
        )?.textContent;
        const detail = activeRow?.querySelector("small")?.textContent;
        const message = label ? `${label}. ${detail ?? ""}` : "";
        if (announcement.textContent !== message)
            announcement.textContent = message;

        if (connection.textContent !== "") {
            connection.textContent = "";
        }
    };

    /** Clears a previously scheduled check, if any. */
    const clearScheduledPoll = (): void => {
        if (timer !== undefined) {
            window.clearTimeout(timer);
            timer = undefined;
        }
    };

    /** Stops timers and in-flight work when the document is being unloaded. */
    const stop = (): void => {
        stopped = true;
        clearScheduledPoll();
        request?.abort();
    };

    /** Ensures polling is sequential and backs off after connection errors. */
    const poll = async (): Promise<void> => {
        if (stopped || polling) {
            return;
        }

        polling = true;
        const controller = new AbortController();
        request = controller;
        const timeout = window.setTimeout(
            () => controller.abort(),
            REQUEST_TIMEOUT_MS,
        );

        try {
            const response = await fetch(STATUS_URL, {
                cache: "no-store",
                credentials: "same-origin",
                headers: { Accept: "application/json" },
                signal: controller.signal,
            });

            if (!response.ok) {
                throw new Error(
                    `Startup endpoint returned HTTP ${response.status}`,
                );
            }

            const payload: unknown = await response.json();
            const state = parseStartupState(payload);

            if (stopped) {
                return;
            }

            failures = 0;

            if (state.kind === "ready") {
                stop();
                window.location.reload();
                return;
            }

            render(state);
        } catch {
            if (!stopped) {
                failures += 1;

                if (
                    connection.textContent !==
                    "Connection interrupted. Reconnecting automatically…"
                ) {
                    connection.textContent =
                        "Connection interrupted. Reconnecting automatically…";
                }

                estimate.textContent = "Waiting for the server";
            }
        } finally {
            window.clearTimeout(timeout);

            if (request === controller) {
                request = undefined;
            }

            polling = false;

            if (!stopped) {
                const baseInterval = document.hidden
                    ? HIDDEN_POLL_MS
                    : VISIBLE_POLL_MS;
                const delay = Math.min(
                    MAX_RETRY_MS,
                    baseInterval * 2 ** Math.min(failures, 5),
                );

                timer = window.setTimeout(() => {
                    timer = undefined;
                    void poll();
                }, delay);
            }
        }
    };

    /** Refreshes promptly when a background tab becomes active again. */
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden && !stopped) {
            clearScheduledPoll();
            void poll();
        }
    });

    window.addEventListener("pagehide", stop);

    // A page restored from the back/forward cache must resume its monitor.
    window.addEventListener("pageshow", (event: PageTransitionEvent) => {
        if (event.persisted) {
            stopped = false;
            failures = 0;
            clearScheduledPoll();
            void poll();
        }
    });

    void poll();
};

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeStartupMonitor, {
        once: true,
    });
} else {
    initializeStartupMonitor();
}
