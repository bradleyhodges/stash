import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { DEFAULT_CIPHERS } from "node:tls";

import type postgres from "postgres";

type Environment = Readonly<Record<string, string | undefined>>;

const [opensslMajor = 0, opensslMinor = 0] = (process.versions.openssl ?? "")
    .split(".")
    .map(Number);
const supportsHybridTls =
    opensslMajor > 3 || (opensslMajor === 3 && opensslMinor >= 5);

// Prefer ChaCha where enabled, preserving the rest of the runtime's TLS policy.
const preferredCipher = "TLS_CHACHA20_POLY1305_SHA256";
const defaultCiphers = DEFAULT_CIPHERS.split(":");
const databaseCiphers = defaultCiphers.includes(preferredCipher)
    ? [
          preferredCipher,
          ...defaultCiphers.filter((cipher) => cipher !== preferredCipher),
      ].join(":")
    : DEFAULT_CIPHERS;

function boundedInteger(
    env: Environment,
    key: string,
    fallback: number,
    maximum: number,
): number {
    const raw = env[key];
    if (raw === undefined) return fallback;
    if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > maximum) {
        throw new Error(`${key} must be an integer from 1 to ${maximum}`);
    }

    return Number(raw);
}

/** Validate database configuration without including connection credentials in errors. */
export function connectionSettings(env: Environment = process.env) {
    let url = env.DATABASE_URL;
    if (!url && env.STASH_DATABASE_URL_FILE) {
        try {
            url = readFileSync(env.STASH_DATABASE_URL_FILE, "utf8").trim();
        } catch {
            throw new Error("The database connection file could not be read");
        }
    }
    if (!url)
        throw new Error("Configure DATABASE_URL or STASH_DATABASE_URL_FILE");
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        throw new Error("DATABASE_URL must be a PostgreSQL URL");
    }
    if (
        !["postgres:", "postgresql:"].includes(parsed.protocol) ||
        !parsed.hostname
    ) {
        throw new Error("DATABASE_URL must be a PostgreSQL URL");
    }
    const applicationName = env.STASH_DATABASE_APPLICATION_NAME ?? "stash";
    if (!/^[a-zA-Z0-9_.:-]{1,63}$/.test(applicationName))
        throw new Error("Invalid database application name");
    if (
        env.STASH_DATABASE_APPLICATION_NAME &&
        [...parsed.searchParams.keys()].some((key) =>
            ["application_name", "options"].includes(key.toLowerCase()),
        )
    )
        throw new Error(
            "URL startup parameters cannot override supervised session identity",
        );
    // URL options can override postgres-js TLS settings. Keep TLS policy in one place.
    if (
        [...parsed.searchParams.keys()].some((key) =>
            key.toLowerCase().startsWith("ssl"),
        )
    ) {
        throw new Error(
            "Configure TLS using DATABASE_SSL and DATABASE_SSL_CA instead of URL parameters",
        );
    }
    if (
        env.DATABASE_SSL !== undefined &&
        !["true", "false"].includes(env.DATABASE_SSL)
    ) {
        throw new Error("DATABASE_SSL must be true or false");
    }
    // Only a genuine loopback endpoint can use implicit plaintext. Query host overrides
    // cannot inherit the exception for the hostname shown in the URL authority.
    const hostname = parsed.hostname.toLowerCase();
    const loopback =
        (hostname === "localhost" ||
            hostname === "[::1]" ||
            (isIP(hostname) === 4 && hostname.startsWith("127."))) &&
        ![...parsed.searchParams.keys()].some((key) =>
            ["host", "hostaddr"].includes(key.toLowerCase()),
        );
    const tls =
        env.DATABASE_SSL === "true" ||
        (env.DATABASE_SSL === undefined &&
            (!loopback || Boolean(env.DATABASE_SSL_CA)));
    const statementTimeout = boundedInteger(
        env,
        "DATABASE_STATEMENT_TIMEOUT_MS",
        15000,
        300000,
    );
    const lockTimeout = boundedInteger(
        env,
        "DATABASE_LOCK_TIMEOUT_MS",
        5000,
        60000,
    );
    const transactionTimeout = boundedInteger(
        env,
        "DATABASE_TRANSACTION_TIMEOUT_MS",
        20000,
        300000,
    );
    const options = {
        prepare: false,
        max: boundedInteger(env, "DATABASE_POOL_MAX", 5, 100),
        idle_timeout: boundedInteger(
            env,
            "DATABASE_IDLE_TIMEOUT_SECONDS",
            20,
            3600,
        ),
        connect_timeout: boundedInteger(
            env,
            "DATABASE_CONNECT_TIMEOUT_SECONDS",
            10,
            120,
        ),
        max_lifetime: 1800,
        ssl: tls
            ? {
                  rejectUnauthorized: true,
                  ciphers: databaseCiphers,
                  ...(supportsHybridTls
                      ? { ecdhCurve: "?SecP384r1MLKEM1024:?MLKEM1024:DEFAULT" }
                      : {}),
                  ...(env.DATABASE_SSL_CA
                      ? { ca: env.DATABASE_SSL_CA.replace(/\\n/g, "\n") }
                      : {}),
              }
            : false,
        connection: {
            application_name: applicationName,
            statement_timeout: statementTimeout,
            lock_timeout: lockTimeout,
            idle_in_transaction_session_timeout: transactionTimeout,
        },
        types: {
            dateText: {
                to: 1082,
                from: [1082, 1114, 1184],
                serialize: (value: unknown) => String(value),
                parse: (value: string) => value,
            },
        },
    } satisfies postgres.Options<Record<string, postgres.PostgresType>>;

    return { url, options, statementTimeout, lockTimeout, transactionTimeout };
}
