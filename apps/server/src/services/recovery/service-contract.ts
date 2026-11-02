import type { Readable } from "node:stream";

import type {
    RecoveryErrorCode,
    RecoveryInput,
    RecoveryStatus,
} from "@repo/setup/recovery";

/**
 * Injected recovery orchestration. Implementations hash operation access tokens,
 * serialize first-run admission with provisioning, and own async work after begin.
 * No credentials or raw diagnostics may appear in returned status values.
 */
export interface RecoveryService {
    available(): boolean | Promise<boolean>;
    /** Admit before maintenance drain; retry an active token idempotently, or create a new terminal retry. */
    begin(
        input: RecoveryInput,
        accessToken: string,
        signal: AbortSignal,
    ): Promise<RecoveryStatus>;
    /** Consume exactly archiveSize once, then return before the background maintenance drain/promotion. */
    upload(
        accessToken: string,
        stream: Readable,
        signal: AbortSignal,
    ): Promise<RecoveryStatus>;
    status(
        accessToken: string,
        signal: AbortSignal,
    ): Promise<RecoveryStatus | null>;
    /** Return actual progress if commit is already irreversible; never report false cancellation. */
    cancel(accessToken: string, signal: AbortSignal): Promise<RecoveryStatus>;
}

/** Only this static code is exposed; service diagnostics remain outside HTTP output. */
export class RecoveryServiceError extends Error {
    constructor(readonly code: RecoveryErrorCode) {
        super("Recovery operation failed.");
        this.name = "RecoveryServiceError";
    }
}
