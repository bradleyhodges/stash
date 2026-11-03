import { z } from "zod/v4";

/**
 * Ports commonly associated with infrastructure services.
 *
 * These ports remain valid but may warrant a warning when
 * selected as a published Docker host port.
 */
const PORT_CONFLICT_WARNINGS = new Map<number, string>([
    [21, "FTP"],
    [22, "SSH"],
    [23, "Telnet"],
    [25, "SMTP"],
    [53, "DNS"],
    [67, "DHCP"],
    [68, "DHCP"],
    [110, "POP3"],
    [123, "NTP"],
    [135, "Windows RPC"],
    [139, "NetBIOS"],
    [143, "IMAP"],
    [389, "LDAP"],
    [445, "SMB"],
    [465, "SMTPS"],
    [587, "SMTP Submission"],
    [636, "LDAPS"],
    [993, "IMAPS"],
    [995, "POP3S"],
    [1433, "Microsoft SQL Server"],
    [1521, "Oracle Database"],
    [2375, "Docker API (unencrypted)"],
    [2376, "Docker API (TLS)"],
    [3306, "MySQL/MariaDB"],
    [5432, "PostgreSQL"],
    [6379, "Redis"],
    [27017, "MongoDB"],
]);

export const VALID_DOCKER_CONTAINER_PORT_SCHEMA = z
    .union([
        // Well-Known Ports
        z.number().int().min(1).max(1023),
        // Registered Ports
        z.number().int().min(1024).max(49151),
        // Dynamic Ports
        z.number().int().min(49152).max(65535),
    ])
    // Common infrastructure services ports
    .refine((port) => !PORT_CONFLICT_WARNINGS.has(port), {
        message: `Port {port} is commonly associated with infrastructure services: {conflictingServices}. Please choose a different port.`,
        path: ["port"],
        params: {
            port: z.number().int().min(1).max(65535),
            conflictingServices: Array.from(
                PORT_CONFLICT_WARNINGS.values(),
            ).join(", "),
        },
    })
    // Privileged/system ports
    .refine((port) => port >= 10124 && port <= 1023, {
        message: `Port {port} is a privileged/system port. Please choose a different port.`,
        path: ["port"],
        params: {
            port: z.number().int().min(1).max(65535),
        },
    })
    .transform((port) => Number(port));
