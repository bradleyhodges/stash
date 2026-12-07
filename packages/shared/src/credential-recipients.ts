import { randomUUID } from "node:crypto";
import type { z } from "zod";
import {
    type CredentialPurpose,
    createCredentialRecipient,
    type credentialEnvelope,
    type credentialRecipient,
} from "./recovery-key-transport.ts";

const RECIPIENT_LIFETIME_MS = 60_000;

interface CredentialRecipientOptions {
    limit?: number;
    sourceLimit?: number;
    clock?: () => number;
}

type Recipient = z.infer<typeof credentialRecipient>;

type Envelope = z.infer<typeof credentialEnvelope>;

type CredentialOpenResult =
    | { readonly status: "expired" }
    | { readonly status: "opened"; readonly value: unknown }
    | { readonly status: "invalid" };

interface CredentialRecipients {
    issue: (
        owner: string,
        purpose: CredentialPurpose,
        signal: AbortSignal,
        source?: string,
    ) => Promise<Recipient | null>;
    open: (
        owner: string,
        purpose: CredentialPurpose,
        envelope: Envelope,
    ) => Promise<CredentialOpenResult>;
    close: () => void;
}

/**
 * Holds a bounded number of short-lived private keys in the process that enforces their scope.
 *
 * @param options - Process and source limits and the clock used to check expiry.
 *
 * @returns The registry for issuing and consuming one-use recipients and releasing pending keys.
 */
export const createCredentialRecipients = ({
    limit = 64,
    sourceLimit = limit,
    clock = Date.now,
}: CredentialRecipientOptions = {}): CredentialRecipients => {
    const pending = new Map<
        string,
        {
            owner: string;
            purpose: CredentialPurpose;
            source: string;
            expiresAt: number;
            timer: NodeJS.Timeout;
            key: ReturnType<typeof createCredentialRecipient>;
        }
    >();

    /**
     * Releases a private key and clears its timer after expiry, use or shutdown.
     *
     * @param id - The recipient whose entry should be removed.
     */
    const discard = (id: string): void => {
        clearTimeout(pending.get(id)?.timer);
        pending.delete(id);
    };

    /** Releases any outstanding recipients when the enforcing process closes. */
    const close = (): void => {
        for (const id of pending.keys()) discard(id);
    };

    /**
     * Issues a recipient for an authenticated caller after request limits have been applied.
     *
     * @param owner - The authenticated scope that may consume the recipient.
     * @param purpose - The credential operation assigned to the recipient.
     * @param signal - The caller's cancellation signal.
     * @param source - The source key used to enforce a separate capacity limit.
     *
     * @returns The public recipient, or `null` when the process or source has reached capacity.
     */
    const issue = async (
        owner: string,
        purpose: CredentialPurpose,
        signal: AbortSignal,
        source: string = "",
    ): Promise<Recipient | null> => {
        signal.throwIfAborted();
        if (pending.size >= limit) return null;

        // Skip the source scan when the global capacity is already at least as restrictive
        if (sourceLimit < limit) {
            let fromSource = 0;
            for (const entry of pending.values())
                if (entry.source === source && ++fromSource >= sourceLimit)
                    return null;
        }

        // Reserve capacity before waiting for key generation so concurrent calls share the same limit
        const id = randomUUID();
        const key = createCredentialRecipient(purpose, id);
        const timer = setTimeout(
            () => discard(id),
            RECIPIENT_LIFETIME_MS,
        ).unref();
        pending.set(id, {
            owner,
            purpose,
            source,
            expiresAt: clock() + RECIPIENT_LIFETIME_MS,
            timer,
            key,
        });

        try {
            const { recipient } = await key;
            signal.throwIfAborted();
            return recipient;
        } catch (error) {
            // A failed or cancelled issuance cannot leave a private key in the registry
            discard(id);
            throw error;
        }
    };

    /**
     * Checks the recipient scope and consumes its key before opening the submitted envelope.
     *
     * @param owner - The authenticated scope consuming the key.
     * @param purpose - The operation the route expects to open.
     * @param envelope - The sealed credentials and their recipient identifier.
     *
     * @returns The open status and, on success, plaintext for the route to validate.
     */
    const open = async (
        owner: string,
        purpose: CredentialPurpose,
        envelope: Envelope,
    ): Promise<CredentialOpenResult> => {
        const id = envelope.recipientId;
        const entry = pending.get(id);
        if (!entry || entry.owner !== owner || entry.purpose !== purpose)
            return { status: "expired" } as const;

        // Consume before awaiting the cryptography so only one request can use this key
        discard(id);
        if (entry.expiresAt <= clock()) return { status: "expired" } as const;

        try {
            const recipient = await entry.key;
            return {
                status: "opened",
                value: await recipient.open(envelope),
            } as const;
        } catch {
            // Keep crypto and decode errors behind the same invalid-envelope status
            return { status: "invalid" } as const;
        }
    };

    return { issue, open, close };
};
