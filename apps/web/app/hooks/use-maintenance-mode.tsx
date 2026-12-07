"use client";

import { RESTORE_PHASES, type RestoreProgress } from "@repo/shared";
import { onlineManager } from "@tanstack/react-query";
import {
    createContext,
    type ReactElement,
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { z } from "zod";
import { BASE_PATH } from "@/lib/basePath";

const FAST_POLL_MS = 5_000;

const NORMAL_POLL_MS = 60_000;

const PROBE_TIMEOUT_MS = 5_000;

// Require consecutive failures to distinguish short proxy interruptions from an outage
const UNREACHABLE_AFTER = 3;

export const MAINTENANCE_EVENT = "stash:maintenance-mode";

const HEALTH_RESPONSE_SCHEMA = z.object({
    mode: z.string().nullish(),
    wasReady: z.boolean().nullish(),
    db: z.boolean().nullish(),
    redis: z.boolean().nullish(),
    restore: z
        .object({
            phase: z.enum([...RESTORE_PHASES, "failed"]),
            message: z.string(),
            startedAt: z.string(),
            error: z.string().optional(),
            failedAtPhase: z.enum(RESTORE_PHASES).optional(),
        })
        .nullish(),
    initStep: z.enum(["migrations", "timescale", "services"]).nullish(),
});

type HealthResponse = z.infer<typeof HEALTH_RESPONSE_SCHEMA>;

type InitStep = NonNullable<HealthResponse["initStep"]>;

interface MaintenanceState {
    /** The server said so: mode maintenance/starting, a restore, or an API 503 */
    isInMaintenance: boolean;
    /** We couldn't get a real answer from /health several times in a row */
    isUnreachable: boolean;
    /** True if the app was previously in ready mode before entering maintenance */
    wasReady: boolean;
    db: boolean;
    redis: boolean;
    /** Present when a database restore is in progress */
    restore: RestoreProgress | null;
    /** Startup phase currently applying; migrations and timescale phases must
     * not be interrupted by a restart */
    initStep: InitStep | null;
}

const INITIAL_MAINTENANCE_STATE: Omit<MaintenanceState, "isUnreachable"> = {
    isInMaintenance: false,
    wasReady: false,
    db: true,
    redis: true,
    restore: null,
    initStep: null,
};

const MaintenanceContext = createContext<MaintenanceState>({
    ...INITIAL_MAINTENANCE_STATE,
    isUnreachable: false,
});

/**
 * Tracks server readiness and pauses queries during confirmed maintenance.
 *
 * @param props - The app tree that receives the latest maintenance status.
 *
 * @returns The maintenance context around the app tree.
 */
export const MaintenanceProvider = ({
    children,
}: {
    children: ReactNode;
}): ReactElement => {
    const [state, setState] = useState<Omit<MaintenanceState, "isUnreachable">>(
        INITIAL_MAINTENANCE_STATE,
    );
    const [failures, setFailures] = useState(0);
    const sawRestoreRef = useRef(false);

    /**
     * Reconciles one health probe with query availability and restore progress.
     */
    const checkHealth = useCallback(async (): Promise<void> => {
        let data: HealthResponse;
        try {
            data = await probeHealth();
        } catch {
            // Leave queries active while reporting a failed or malformed readiness probe
            setFailures((n) => n + 1);

            return;
        }

        setFailures(0);

        const inMaintenance =
            data.mode === "maintenance" || data.mode === "starting";
        // Pause queries while the server confirms that its API returns 503
        onlineManager.setOnline(!inMaintenance);

        if (data.restore && data.restore.phase !== "failed")
            sawRestoreRef.current = true;

        // Reload when the server recovers after a restore because the old session has been purged
        if (sawRestoreRef.current && !inMaintenance) {
            sawRestoreRef.current = false;
            window.location.reload();

            return;
        }

        setState({
            isInMaintenance: inMaintenance,
            wasReady: data.wasReady === true || !inMaintenance,
            db: data.db ?? false,
            redis: data.redis ?? false,
            restore: data.restore ?? null,
            initStep: data.initStep ?? null,
        });
    }, []);

    useEffect(() => {
        void checkHealth();
    }, [checkHealth]);

    const pollFast = state.isInMaintenance || failures > 0;

    // Poll faster during maintenance or recovery while the app is visible
    useEffect(() => {
        const interval = setInterval(
            () => {
                if (document.visibilityState === "hidden") return;
                void checkHealth();
            },
            pollFast ? FAST_POLL_MS : NORMAL_POLL_MS,
        );

        return () => clearInterval(interval);
    }, [pollFast, checkHealth]);

    useEffect(() => {
        const onVisible = (): void => {
            if (document.visibilityState === "visible") void checkHealth();
        };
        document.addEventListener("visibilitychange", onVisible);

        return () =>
            document.removeEventListener("visibilitychange", onVisible);
    }, [checkHealth]);

    // The API client fires this on a 503 that carries the maintenance flag
    useEffect(() => {
        const handler = (): void => {
            onlineManager.setOnline(false);
            setState((prev) => ({ ...prev, isInMaintenance: true }));
            void checkHealth();
        };
        globalThis.addEventListener(MAINTENANCE_EVENT, handler);

        return () => globalThis.removeEventListener(MAINTENANCE_EVENT, handler);
    }, [checkHealth]);

    const isUnreachable = failures >= UNREACHABLE_AFTER;

    // Clear stale restore and service indicators once the last health response can no longer be trusted
    const value = useMemo(
        () =>
            isUnreachable
                ? {
                      ...state,
                      isUnreachable,
                      db: false,
                      redis: false,
                      restore: null,
                      initStep: null,
                  }
                : { ...state, isUnreachable },
        [state, isUnreachable],
    );

    return (
        <MaintenanceContext.Provider value={value}>
            {children}
        </MaintenanceContext.Provider>
    );
};

export const useMaintenanceMode = (): MaintenanceState =>
    useContext(MaintenanceContext);

/**
 * Loads health from the managed server or the standalone readiness route.
 *
 * @returns The validated health data or a ready status for a plain OK response.
 *
 * @throws {Error} If the probe fails or the response cannot be read as health data.
 */
const probeHealth = async (): Promise<HealthResponse> => {
    const response = await fetch(`${BASE_PATH}/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (!response.ok)
        throw new Error(`health probe returned ${response.status}`);

    // The standalone readiness route returns plain OK while the managed runtime returns JSON
    const contentType = response.headers.get("content-type");
    if (contentType?.includes("text/plain")) {
        if ((await response.text()).trim() === "OK")
            return { mode: "ready", db: true };

        throw new Error("Invalid health response");
    }
    if (!contentType?.includes("application/json"))
        throw new Error("Invalid health response");

    return HEALTH_RESPONSE_SCHEMA.parse(await response.json());
};
