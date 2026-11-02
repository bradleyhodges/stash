export type StartupPhase = "connectivity" | "recovery" | "migrations" | "web";
export interface StartupUpdate {
    phase: "recovery" | "migrations";
    completed?: number;
    total?: number;
}

const tasks = [
    { id: "connectivity", label: "Connect to your database" },
    { id: "recovery", label: "Check stored files and recovery state" },
    { id: "migrations", label: "Check and apply database updates" },
    { id: "web", label: "Start the web application" },
] as const;

/** Track completed work, with a deliberately approximate estimate from observed throughput. */
export const createStartupProgress = (now: () => number = Date.now) => {
    let startedAt = now();
    let phase: StartupPhase = "connectivity";
    let completed = 0;
    let total = 0;
    let finished = false;
    let retryAt: number | null = null;
    let migrationStartedAt: number | null = null;

    return {
        reset({ preserveElapsed = false }: { preserveElapsed?: boolean } = {}) {
            if (!preserveElapsed) startedAt = now();
            phase = "connectivity";
            completed = 0;
            total = 0;
            finished = false;
            retryAt = null;
            migrationStartedAt = null;
        },
        phase(next: StartupPhase) {
            phase = next;
            retryAt = null;
        },
        update(update: StartupUpdate) {
            phase = update.phase;
            if (update.completed !== undefined && update.total !== undefined) {
                migrationStartedAt ??= now();
                completed = update.completed;
                total = update.total;
            }
        },
        retry(delay: number) {
            retryAt = now() + delay;
        },
        finish() {
            finished = true;
            retryAt = null;
        },
        snapshot() {
            const current = tasks.findIndex((task) => task.id === phase);
            const fraction =
                phase === "migrations" && total > 0 ? completed / total : 0;
            const units = current + fraction;
            const elapsedMs = Math.max(0, now() - startedAt);
            // A web compiler or unavailable dependency has no measurable remaining work.
            // Never show a countdown to readiness while blocked or waiting on that process.
            const migrationElapsed =
                migrationStartedAt === null
                    ? 0
                    : Math.max(0, now() - migrationStartedAt);
            const estimateSeconds = finished
                ? 0
                : retryAt !== null ||
                    phase !== "migrations" ||
                    migrationElapsed < 1000 ||
                    completed === 0 ||
                    completed === total
                  ? null
                  : Math.max(
                        5,
                        Math.ceil(
                            ((migrationElapsed / completed) *
                                (total - completed)) /
                                5000,
                        ) * 5,
                    );

            return {
                ready: finished,
                percent: finished
                    ? 100
                    : Math.min(99, Math.floor((units / tasks.length) * 100)),
                elapsedSeconds: Math.floor(elapsedMs / 1000),
                estimateSeconds,
                retrySeconds:
                    retryAt === null
                        ? null
                        : Math.max(0, Math.ceil((retryAt - now()) / 1000)),
                tasks: tasks.map((task, index) => ({
                    ...task,
                    status:
                        finished || index < current
                            ? "complete"
                            : index === current
                              ? retryAt === null
                                  ? "active"
                                  : "waiting"
                              : "pending",
                    detail:
                        task.id === "migrations" && total > 0
                            ? `${completed} of ${total} updates checked`
                            : null,
                })),
            };
        },
    };
};
