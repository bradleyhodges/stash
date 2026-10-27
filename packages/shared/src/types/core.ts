/**
 * @license
 * Copyright (c) 2026 Bradley Hodges. All rights reserved.
 *
 * Portions of this code are derived from `connorgallopo/Tracearr`:
 * Copyright (c) 2025 Connor Gallopo.
 * Licensed under the AGPL-3.0 license.
 *
 * Original source available at: https://github.com/connorgallopo/Tracearr
 *
 * Use of this source code is governed by an AGPL-3.0 license that can be
 * found in the LICENSE file in the root directory of this source tree.
 */

// ============================================================================
// API types
// ============================================================================

export interface ApiError {
    statusCode: number;
    error: string;
    message: string;
    code?: string;
}

export type TrendBucket = "day" | "week" | "month";

// ============================================================================
// Backup & Restore
// ============================================================================

export interface BackupMetadata {
    format: 1;
    createdAt: string;
    app: {
        version: string;
        commit: string;
        tag: string;
    };
    database: {
        pgVersion: string;
        migrationCount: number;
        latestMigration: string;
        tableCount: number;
        databaseSize: number;
        timescaleVersion: string;
        timescaleToolkitVersion: string | null;
    };
    counts: {
        sessions: number;
        users: number;
        servers: number;
        /** Absent in manifests written before the rename, which count automations as `rules`. */
        automations?: number;
        libraryItems: number;
        rules?: number;
    };
}

export type RestorePhase =
    | "validating"
    | "creating_restore_point"
    | "shutting_down"
    | "restoring_database"
    | "running_migrations"
    | "rebuilding_aggregates"
    | "restarting"
    | "complete"
    | "failed";

/** Ordered restore phases (excludes 'failed') for progress UI rendering. */
export const RESTORE_PHASES: Exclude<RestorePhase, "failed">[] = [
    "validating",
    "creating_restore_point",
    "shutting_down",
    "restoring_database",
    "running_migrations",
    "rebuilding_aggregates",
    "restarting",
    "complete",
];

export interface RestoreProgress {
    phase: RestorePhase;
    message: string;
    startedAt: string;
    error?: string;
    /** When phase is 'failed', indicates which phase the failure occurred in. */
    failedAtPhase?: Exclude<RestorePhase, "failed">;
}

export type BackupType = "manual" | "scheduled" | "uploaded";

export interface BackupListItem {
    filename: string;
    size: number;
    createdAt: string;
    type: BackupType;
    metadata: BackupMetadata;
}

export type BackupScheduleType = "disabled" | "daily" | "weekly" | "monthly";
