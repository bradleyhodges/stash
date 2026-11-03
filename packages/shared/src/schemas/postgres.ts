import { z } from "zod";

/**
 * Defines the valid components of a PostgreSQL connection URL.
 *
 * This validator targets TCP-based database connections used by
 * Stash rather than every connection format supported by libpq.
 */
const PERCENT_ENCODED = String.raw`%[0-9A-Fa-f]{2}`;
const USERINFO_CHARACTER = String.raw`[A-Za-z0-9._~!$&'()*+,;=-]`;
const USERNAME = `(?:${USERINFO_CHARACTER}|${PERCENT_ENCODED})+`;
const PASSWORD_CHARACTER = String.raw`[A-Za-z0-9._~!$&'()*+,;=:-]`;
const PASSWORD = `(?:${PASSWORD_CHARACTER}|${PERCENT_ENCODED})+`;

/**
 * Supports Docker Compose required-variable interpolation.
 *
 * Examples:
 * ${DB_PASSWORD}
 * ${DB_PASSWORD:?Password is required}
 * ${DB_PASSWORD?Password is required}
 */
const COMPOSE_VARIABLE = String.raw`\$\{[A-Za-z_][A-Za-z0-9_]*(?::?\?[^}\r\n]*)?\}`;
const HOSTNAME = String.raw`[A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?`;
const IPV6_HOST = String.raw`\[[0-9A-Fa-f:.]+\]`;
const HOST = `(?:${HOSTNAME}|${IPV6_HOST})`;
const PORT = String.raw`[0-9]{1,5}`;
const DATABASE_CHARACTER = String.raw`[A-Za-z0-9._~!$&'()*+,;=:@-]`;
const DATABASE = `(?:${DATABASE_CHARACTER}|${PERCENT_ENCODED})+`;
const QUERY_CHARACTER = String.raw`[A-Za-z0-9._~!$'()*+,;:@/?-]`;
const QUERY_VALUE = `(?:${QUERY_CHARACTER}|${PERCENT_ENCODED})*`;
const QUERY =
    String.raw`[A-Za-z_][A-Za-z0-9_]*=` +
    QUERY_VALUE +
    `(?:&[A-Za-z_][A-Za-z0-9_]*=${QUERY_VALUE})*`;

/**
 * Creates a strict PostgreSQL connection URL expression.
 *
 * @param allowInterpolation - Whether Docker Compose variable
 * interpolation is permitted within the password.
 * @returns A compiled PostgreSQL URL regular expression.
 */
const createDatabaseUrlRegex = (allowInterpolation: boolean): RegExp => {
    const password = allowInterpolation
        ? `(?:${PASSWORD_CHARACTER}|${PERCENT_ENCODED}|${COMPOSE_VARIABLE})+`
        : PASSWORD;

    return new RegExp(
        `^postgres(?:ql)?:\\/\\/` +
            `${USERNAME}:` +
            `${password}@` +
            `${HOST}` +
            `(?::${PORT})?` +
            `\\/${DATABASE}` +
            `(?:\\?${QUERY})?$`,
    );
};

/**
 * Validates the resolved PostgreSQL connection URL.
 *
 * Rejects unresolved Docker Compose interpolation expressions.
 */
const DATABASE_URL_REGEX = createDatabaseUrlRegex(false);

/**
 * Validates PostgreSQL connection URL templates.
 *
 * Additionally permits Docker Compose variable interpolation
 * within the password component.
 */
const _DATABASE_URL_TEMPLATE_REGEX = createDatabaseUrlRegex(true);

/**
 * Validates PostgreSQL connection URLs at the syntax level.
 *
 * Further validation of port ranges, addresses, and driver-
 * specific connection parameters is performed separately.
 */
export const DATABASE_URL_SYNTAX_SCHEMA = z
    .string()
    .min(1, "DATABASE_URL is required.")
    .max(8192, "DATABASE_URL exceeds the maximum allowed length.")
    .regex(
        DATABASE_URL_REGEX,
        "DATABASE_URL must be a valid PostgreSQL connection URL.",
    )
    .superRefine((value, context) => {
        let url: URL;

        try {
            url = new URL(value);
        } catch {
            context.addIssue({
                code: "custom",
                message: "DATABASE_URL could not be parsed.",
            });

            return;
        }

        const portMatch = value.match(
            /^postgres(?:ql)?:\/\/[^@]+@(?:\[[^\]]+\]|[^:/?#]+):([0-9]{1,5})\//,
        );

        if (portMatch) {
            const port = Number(portMatch[1]);

            if (port < 1 || port > 65535) {
                context.addIssue({
                    code: "custom",
                    message: "Database port must be between 1 and 65535.",
                });
            }
        }

        if (!url.hostname) {
            context.addIssue({
                code: "custom",
                message: "Database hostname is required.",
            });
        }
    });
