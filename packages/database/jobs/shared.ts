import type { Transaction } from "../transaction";

export interface ScheduleRow {
    id: string;
    enabled: boolean;
    schedule: string;
    timezone: string;
    version: number;
    next_run_at: string;
    updated_at: string;
}

/** Reads the database clock used by concurrent schedulers and lease holders. */
export const databaseNow = async (sql: Transaction): Promise<Date> => {
    const [row] = await sql<{ now: string }[]>`select clock_timestamp() as now`;
    if (!row) throw new Error("Database clock is unavailable");

    return new Date(row.now);
};
