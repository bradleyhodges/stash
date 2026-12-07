import { z } from "zod";

/**
 * Defines the grammar for resolved, TCP-based PostgreSQL connection URLs.
 */
const PERCENT_ENCODED = "%[0-9A-Fa-f]{2}";

const USERINFO_CHARACTER = "[A-Za-z0-9._~!$&'()*+,;=-]";

const USERNAME = `(?:${USERINFO_CHARACTER}|${PERCENT_ENCODED})+`;

const PASSWORD_CHARACTER = "[A-Za-z0-9._~!$&'()*+,;=:-]";

const PASSWORD = `(?:${PASSWORD_CHARACTER}|${PERCENT_ENCODED})+`;

const HOSTNAME = "[A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?";

const IPV6_HOST = String.raw`\[[0-9A-Fa-f:.]+\]`;

const HOST = `(?:${HOSTNAME}|${IPV6_HOST})`;

const PORT = "[0-9]{1,5}";

const DATABASE_CHARACTER = "[A-Za-z0-9._~!$&'()*+,;=:@-]";

const DATABASE = `(?:${DATABASE_CHARACTER}|${PERCENT_ENCODED})+`;

const QUERY_CHARACTER = "[A-Za-z0-9._~!$'()*+,;:@/?-]";

const QUERY_VALUE = `(?:${QUERY_CHARACTER}|${PERCENT_ENCODED})*`;

const QUERY = `[A-Za-z_][A-Za-z0-9_]*=${QUERY_VALUE}(?:&[A-Za-z_][A-Za-z0-9_]*=${QUERY_VALUE})*`;

const DATABASE_URL_REGEX = new RegExp(
    String.raw`^postgres(?:ql)?://${USERNAME}:${PASSWORD}@${HOST}(?::${PORT})?/${DATABASE}(?:\?${QUERY})?$`,
);

const EXPLICIT_PORT_PATTERN =
    /^postgres(?:ql)?:\/\/[^@]+@(?:\[[^\]]+\]|[^:/?#]+):([0-9]{1,5})\//;

const MAX_DATABASE_URL_LENGTH = 8_192;

/**
 * Validates PostgreSQL connection URLs at the syntax level.
 *
 * Further validation of port ranges, addresses, and driver-
 * specific connection parameters is performed separately.
 */
export const DATABASE_URL_SYNTAX_SCHEMA = z
    .string()
    .min(1, "DATABASE_URL is required.")
    .max(
        MAX_DATABASE_URL_LENGTH,
        "DATABASE_URL exceeds the maximum allowed length.",
    )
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

        // Read the explicit port before URL normalization can discard it
        const portMatch = value.match(EXPLICIT_PORT_PATTERN);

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
