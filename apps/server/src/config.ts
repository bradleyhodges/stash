export type Environment = Readonly<Record<string, string | undefined>>;

function integer(
    env: Environment,
    key: string,
    fallback: number,
    maximum: number,
): number {
    const value = env[key];
    if (value === undefined) return fallback;
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > maximum)
        throw new Error(`Invalid ${key}`);

    return Number(value);
}

/** Only a literal loopback origin is accepted; DNS cannot redirect the private upstream. */
export function readConfig(env: Environment = process.env) {
    let nextOrigin: URL;
    try {
        nextOrigin = new URL(env.NEXT_ORIGIN ?? "http://127.0.0.1:6351");
    } catch {
        throw new Error("Invalid NEXT_ORIGIN");
    }
    if (
        nextOrigin.protocol !== "http:" ||
        !["127.0.0.1", "[::1]"].includes(nextOrigin.hostname) ||
        nextOrigin.username ||
        nextOrigin.password ||
        nextOrigin.pathname !== "/" ||
        nextOrigin.search ||
        nextOrigin.hash
    )
        throw new Error(
            "NEXT_ORIGIN must be an HTTP loopback origin without credentials or a path",
        );
    const port = integer(env, "PORT", 6350, 65535);
    if (Number(nextOrigin.port || 80) === port)
        throw new Error("NEXT_ORIGIN must use a different port");

    return {
        port,
        host: env.HOST ?? "0.0.0.0",
        nextOrigin,
        trustProxy: env.TRUST_PROXY,
        corsOrigins: (env.CORS_ORIGIN ?? "")
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean),
        connectivityRetryMs: integer(
            env,
            "CORE_CONNECTIVITY_RETRY_MS",
            10_000,
            300_000,
        ),
        migrationRetryMs: integer(
            env,
            "CORE_MIGRATION_RETRY_MS",
            60_000,
            3_600_000,
        ),
        healthIntervalMs: integer(
            env,
            "CORE_HEALTH_INTERVAL_MS",
            10_000,
            60_000,
        ),
        shutdownTimeoutMs: integer(env, "SHUTDOWN_GRACE_MS", 8_000, 60_000),
        proxyIdleTimeoutMs: integer(
            env,
            "NEXT_PROXY_IDLE_TIMEOUT_MS",
            60_000,
            300_000,
        ),
        development: env.NODE_ENV !== "production",
    };
}

export type RuntimeConfig = ReturnType<typeof readConfig>;
