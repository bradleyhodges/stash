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

/** One writer per log directory; stdout remains available when the mounted volume fails. */
export function createApplicationLogger(
    configuration: LogConfiguration = logConfiguration(),
) {
    const credentials = logEnvironmentCredentials();
    const logger = createLogger({
        level: configuration.level,
        format: format.combine(format.timestamp(), format.json()),
        transports: [new transports.Console()],
        exitOnError: false,
    });
    let fileAvailable = configuration.fileEnabled;
    const unavailable = (error: unknown) => {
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
    const write = (level: LogLevel, event: LogEvent, details?: LogDetails) => {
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
}

const globalLogger = globalThis as typeof globalThis & {
    stashApplicationLogger?: ReturnType<typeof createApplicationLogger>;
    stashCoreApplicationLogger?: ReturnType<typeof createApplicationLogger>;
};

export function applicationLogger() {
    globalLogger.stashApplicationLogger ??= createApplicationLogger();

    return globalLogger.stashApplicationLogger;
}

/** Core owns only core.log and its rotations, sharing the web viewer's configured root. */
export const coreApplicationLogger = () => {
    globalLogger.stashCoreApplicationLogger ??= createApplicationLogger({
        ...logConfiguration(),
        stream: "core",
    });

    return globalLogger.stashCoreApplicationLogger;
};
