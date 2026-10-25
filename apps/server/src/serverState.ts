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

import type { RestoreProgress } from "@repo/shared";

/**
 * Server operational state singleton.
 *
 * Tracks whether the server is starting up, in maintenance mode
 * (DB/Redis unavailable), or fully ready.
 */
type ServerMode = "starting" | "maintenance" | "ready";

type ModeChangeListener = (newMode: ServerMode, prevMode: ServerMode) => void;

let mode: ServerMode = "starting";
let wasReady = false;
let servicesInitialized = false;
let pgHealthy = false;
const listeners: ModeChangeListener[] = [];

export const getServerMode = (): ServerMode => {
    return mode;
};

export const setServerMode = (_mode: ServerMode): void => {
    const prev = mode;
    mode = _mode;
    if (mode === "ready") wasReady = true;

    if (prev !== mode)
        for (const listener of listeners) {
            listener(mode, prev);
        }
};

/** Register a callback that fires whenever the server mode changes. */
export const onModeChange = (listener: ModeChangeListener): void => {
    listeners.push(listener);
};

export const isMaintenance = (): boolean => {
    return mode === "maintenance";
};

/**
 * Which startup phase is running while the server is not yet ready. A
 * non-null value means killing the process risks interrupting half-applied
 * work (database migrations, aggregate rebuilds); /health surfaces it so the
 * UI can warn against restarting.
 */
export type InitStep = "migrations" | "timescale" | "services";

let initStep: InitStep | null = null;

export const getInitStep = (): InitStep | null => {
    return initStep;
};

export const setInitStep = (step: InitStep | null): void => {
    initStep = step;
};

/** True if the server has ever reached 'ready' mode during this process lifetime. */
export const wasEverReady = (): boolean => {
    return wasReady;
};

export const isServicesInitialized = (): boolean => {
    return servicesInitialized;
};

export const setServicesInitialized = (v: boolean): void => {
    servicesInitialized = v;
};

/** Cached DB health from the background health check interval. */
export const isPgHealthy = (): boolean => {
    return pgHealthy;
};

export const setPgHealthy = (v: boolean): void => {
    pgHealthy = v;
};

let restoring = false;
let restoreProgress: RestoreProgress | null = null;

export const isRestoring = (): boolean => {
    return restoring;
};

export const setRestoring = (v: boolean): void => {
    restoring = v;
};

export const getRestoreProgress = (): RestoreProgress | null => {
    return restoreProgress;
};

export const setRestoreProgress = (p: RestoreProgress | null): void => {
    restoreProgress = p;
};

let lastMigrationError: string | null = null;

export const getLastMigrationError = (): string | null => {
    return lastMigrationError;
};

export const setLastMigrationError = (message: string | null): void => {
    lastMigrationError = message;
};
