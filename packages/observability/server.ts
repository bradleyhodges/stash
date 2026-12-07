import "server-only";

import { mkdirSync } from "node:fs";
import { createLogger, format, transports } from "winston";
import {
    type LogConfiguration,
    logConfiguration,
    logEnvironmentCredentials,
    logFilename,
} from "./log-config";
import {
    type LogDetails,
    type LogEvent,
    type LogLevel,
    logEvents,
    safeErrorDetails,
    safeLogDetails,
} from "./log-record";

interface ApplicationLogger {
    info: (event: LogEvent, details?: LogDetails) => void;
    warn: (event: LogEvent, details?: LogDetails) => void;
    error: (event: LogEvent, details?: LogDetails) => void;
    debug: (event: LogEvent, details?: LogDetails) => void;
    fileAvailable: () => boolean;
    logger: ReturnType<typeof createLogger>;
}

const globalLogger = globalThis as typeof globalThis & {
    stashApplicationLogger?: ApplicationLogger;
    stashCoreApplicationLogger?: ApplicationLogger;
};

/**
 * Creates a structured writer for one log stream, with console output available after a file failure.
 *
 * @param configuration - The stream, destination, rotation budget and logging level.
 *
 * @returns The event writer, file availability check and underlying Winston logger.
 */
export const createApplicationLogger = (
    configuration: LogConfiguration = logConfiguration(),
): ApplicationLogger => {
    // Start with the console transport so a file setup failure still leaves a working logger
    const credentials = logEnvironmentCredentials();
    const logger = createLogger({
        level: configuration.level,
        format: format.combine(format.timestamp(), format.json()),
        transports: [new transports.Console()],
        exitOnError: false,
    });
    let fileAvailable = configuration.fileEnabled;

    /**
     * Reports a storage failure directly to stderr so the failed transport cannot emit it again.
     *
     * @param error - The error reported by the logger or file setup.
     */
    const unavailable = (error: unknown): void => {
        fileAvailable = false;
        process.stderr.write(
            `${JSON.stringify({
                timestamp: new Date().toISOString(),
                level: "error",
                event: "logs.unavailable",
                message: logEvents["logs.unavailable"],
                details: safeLogDetails(
                    {
                        ...safeErrorDetails(error, credentials),
                        operation: "log_storage",
                        context: {
                            directory: configuration.directory,
                            stream: configuration.stream ?? "application",
                            action: "Check log directory permissions and available disk space, then restart the server.",
                        },
                    },
                    credentials,
                ),
            })}\n`,
        );
    };

    // Detach a failed file transport while preserving existing console output
    logger.on(
        "error",
        (error: unknown, transport?: InstanceType<typeof transports.File>) => {
            unavailable(error);

            if (transport instanceof transports.File) {
                logger.remove(transport);
                transport.close?.();
            }
        },
    );

    // Restrict permissions on the log directory and the files created by Winston
    if (configuration.fileEnabled) {
        try {
            mkdirSync(configuration.directory, {
                recursive: true,
                mode: 0o700,
            });

            const file = new transports.File({
                dirname: configuration.directory,
                filename: logFilename(0, configuration.stream),
                maxsize: configuration.maxBytes,
                maxFiles: configuration.maxFiles,
                tailable: true,
                eol: "\n",
                options: { flags: "a", mode: 0o600 },
            });
            logger.add(file);
        } catch (error) {
            unavailable(error);
        }
    }

    /**
     * Accepts only registered events and sanitizes their details before any transport receives them.
     *
     * @param level - The severity Winston uses to filter the event.
     * @param event - The event key that supplies the fixed message.
     * @param details - Application details to sanitize before writing.
     */
    const write = (
        level: LogLevel,
        event: LogEvent,
        details?: LogDetails,
    ): void => {
        if (!Object.hasOwn(logEvents, event)) return;

        logger.log(level, logEvents[event], {
            event,
            details: safeLogDetails(details, credentials),
        });
    };

    return {
        info: (event: LogEvent, details?: LogDetails) =>
            write("info", event, details),
        warn: (event: LogEvent, details?: LogDetails) =>
            write("warn", event, details),
        error: (event: LogEvent, details?: LogDetails) =>
            write("error", event, details),
        debug: (event: LogEvent, details?: LogDetails) =>
            write("debug", event, details),
        fileAvailable: () => fileAvailable,
        logger,
    };
};

/**
 * Reuses the web writer across module reloads so a stream has one rotation owner.
 *
 * @returns The process-wide web logger.
 */
export const applicationLogger = (): ApplicationLogger => {
    globalLogger.stashApplicationLogger ??= createApplicationLogger();

    return globalLogger.stashApplicationLogger;
};

/**
 * Reuses the core writer for `core.log` and its rotations in the configured log directory.
 *
 * @returns The process-wide core logger.
 */
export const coreApplicationLogger = (): ApplicationLogger => {
    globalLogger.stashCoreApplicationLogger ??= createApplicationLogger({
        ...logConfiguration(),
        stream: "core",
    });

    return globalLogger.stashCoreApplicationLogger;
};
