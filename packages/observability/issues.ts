import type {
    ErrorEvent,
    EventHint,
    ProfileChunk,
    StackFrame,
} from "@sentry/core";

export const ISSUE_MESSAGE = "Unexpected Stash application error";

const EXPECTED_TYPE =
    /^(?:AbortError|ResponseAborted|TimeoutError|ZodError|DomainError|IdentifierError|WealthAccessError|NotificationError|InstanceConfigError|Redbark(?:Api|Client)Error|ProError|MaintenanceError|Backup(?:Process)?Error|Recovery\w+Error|ChunkLoadError|NotAllowedError|QuotaExceededError|NetworkError|AuthError)$/;
const EXPECTED_CODE =
    /^(?:E(?:CONN\w+|ACCES|PERM|NOSPC|PIPE|NOTFOUND|TIMEDOUT|HOSTUNREACH|NETWORKUNREACH|NETUNREACH|AI_AGAIN|ROFS|NOENT)|UND_ERR_\w+|ERR_TLS_\w+|ABORT_ERR|28...|08...|53...|57014|57P0[123]|2350[35]|CORE_DATABASE_BUSY|invalid_api_key|unauthorized|rate_limit\w*)$/i;
const PROVIDER_FAILURE =
    /^(?:invalid_configuration|(?:provider|stripe|goldapi|brandfetch(?:_logo)?|openai|redbark)_(?:not_configured|credentials|permissions|rate_limited|unavailable|timeout|cancelled|insufficient_quota|http_[45]\d\d))$/i;
const EXPECTED_MESSAGE =
    /NEXT_(?:REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)|DYNAMIC_SERVER_USAGE|(?:invalid|missing|expired|incorrect|unauthori[sz]ed|revoked).{0,32}(?:api[ _-]?key|credential|access token|authentication|password)|(?:api[ _-]?key|credential|token).{0,24}(?:invalid|missing|expired|revoked)|\b(?:HTTP|status(?: code)?)\s*[:=]?\s*[45]\d\d\b|failed to fetch|fetch failed|network request failed|networkerror|load failed|loading chunk|aborted|unauthori[sz]ed|forbidden|rate limit|timed? ?out|logo unavailable|hydration failed|ResizeObserver loop|failed to find server action|server components render/i;
const ERROR_TYPES = new Set([
    "TypeError",
    "RangeError",
    "ReferenceError",
    "SyntaxError",
    "AggregateError",
    "AssertionError",
    "URIError",
]);

/** Reject anticipated failures before a provider or wrapper loses its original status. */
export const expectedFailure = (error: unknown): boolean => {
    // Limit traversal even when a third-party exception has a circular cause
    for (let depth = 0; depth < 6 && error instanceof Error; depth++) {
        const status =
            "status" in error
                ? error.status
                : "statusCode" in error
                  ? error.statusCode
                  : undefined;

        if (typeof status === "number" && status >= 400 && status < 500)
            return true;
        if (
            EXPECTED_TYPE.test(error.name) ||
            EXPECTED_MESSAGE.test(error.message)
        )
            return true;
        // Provider clients may expose only a stable code when wrapping an HTTP response
        if ("code" in error) {
            const code = String(error.code);
            if (EXPECTED_CODE.test(code) || PROVIDER_FAILURE.test(code))
                return true;
        }

        error = error.cause;
    }

    return false;
};

/** Remove origins, checkout paths and URL parameters while keeping bundle names for debug IDs. */
const sourceFile = (file?: string): string | undefined => {
    if (!file) return;

    const path = file.replaceAll("\\", "/").split(/[?#]/)[0] ?? "";
    if (
        path.includes("/node_modules/") ||
        /^(?:chrome|moz|safari)-extension:/.test(path)
    )
        return;

    // Only accept Stash source files and generated application chunks
    const match = path.match(
        /(?:^|\/)((?:_next\/static\/chunks|\.next\/(?:dev\/)?server|apps\/(?:web|server)|packages\/[\w-]+)\/[\w./()[\]@~$%-]+\.[cm]?[jt]sx?)$/,
    );
    return match && !match[1]?.includes("..")
        ? `app:///${match[1]}`
        : undefined;
};

/** Keep static function identifiers without arguments, evaluated source or bound data. */
const functionName = (name?: string): string =>
    name && /^[\w.$<>]{1,100}$/.test(name) ? name : "?";

/** Preserve matching debug IDs when paths are rewritten for privacy. */
const debugImages = (meta: ErrorEvent["debug_meta"]) =>
    (meta?.images ?? []).flatMap((image) => {
        const file = sourceFile(image.code_file);
        if (!file || image.type !== "sourcemap") return [];

        return [
            { type: image.type, code_file: file, debug_id: image.debug_id },
        ];
    });

/** Drop non-application frames and keep only code locations needed for symbolication. */
const stackFrame = (frame: StackFrame): StackFrame[] => {
    const filename = sourceFile(frame.abs_path ?? frame.filename);
    if (!filename) return [];

    return [
        {
            filename,
            abs_path: filename,
            function: functionName(frame.function),
            lineno: frame.lineno,
            colno: frame.colno,
            in_app: true,
        },
    ];
};

/** Build an error event from approved fields only. Never forward raw messages or scope data. */
export const applicationIssue = (
    event: ErrorEvent,
    hint: EventHint,
    runtime: string,
): ErrorEvent | null => {
    const values = event.exception?.values ?? [];
    const exception = values.at(-1);
    if (
        !exception ||
        (event.level && !["error", "fatal"].includes(event.level))
    )
        return null;

    // Reject external scripts even if the call stack includes an application event handler
    const stack = exception.stacktrace?.frames ?? [];
    // Core compiles the same filter without the browser DOM declarations
    const host = globalThis as typeof globalThis & {
        location?: { origin: string };
    };
    const origin = runtime === "browser" ? host.location?.origin : undefined;

    if (
        expectedFailure(hint.originalException) ||
        values.some(
            ({ type, value }) =>
                EXPECTED_TYPE.test(type ?? "") ||
                PROVIDER_FAILURE.test(value ?? "") ||
                EXPECTED_MESSAGE.test(value ?? ""),
        ) ||
        stack.some(
            ({ filename = "" }) =>
                /extension:|^blob:|^data:/.test(filename) ||
                (origin &&
                    /^https?:\/\//.test(filename) &&
                    !filename.startsWith(`${origin}/`)),
        )
    )
        return null;

    const frames = stack.flatMap(stackFrame);
    if (!frames.length) return null;

    const type = ERROR_TYPES.has(exception.type ?? "")
        ? exception.type
        : "Error";
    const handled = exception.mechanism?.handled ?? true;
    return {
        type: undefined,
        event_id: event.event_id,
        timestamp: event.timestamp,
        platform: event.platform,
        environment: event.environment,
        release: event.release,
        level: event.level,
        tags: { runtime },
        exception: {
            values: [
                {
                    type,
                    value: ISSUE_MESSAGE,
                    mechanism: { type: "generic", handled },
                    stacktrace: { frames },
                },
            ],
        },
        debug_meta: { images: debugImages(event.debug_meta) },
    };
};

/** Retain sample indices while removing host paths and third-party frame details. */
export const anonymousProfile = (chunk: ProfileChunk): ProfileChunk => ({
    chunk_id: chunk.chunk_id,
    profiler_id: chunk.profiler_id,
    client_sdk: chunk.client_sdk,
    platform: chunk.platform,
    version: chunk.version,
    release: chunk.release,
    environment: chunk.environment,
    debug_meta: { images: debugImages(chunk.debug_meta) },
    profile: {
        samples: chunk.profile.samples,
        stacks: chunk.profile.stacks,
        thread_metadata: chunk.profile.thread_metadata,
        frames: chunk.profile.frames.map((frame) => {
            const file = sourceFile(frame.abs_path ?? frame.file);
            if (!file) return { function: "(external)", in_app: false };

            return {
                file,
                abs_path: file,
                function: functionName(frame.function),
                lineno: frame.lineno,
                colno: frame.colno,
                in_app: true,
            };
        }),
    },
});
