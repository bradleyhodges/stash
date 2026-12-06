import { randomUUID } from "node:crypto";

import type { z } from "zod";

import {
    type CredentialPurpose,
    createCredentialRecipient,
    type credentialEnvelope,
} from "./recovery-key-transport.ts";

const lifetimeMs = 60_000;

/** Hold a bounded number of short-lived private keys in the enforcing process. */
export const createCredentialRecipients = ({
    limit = 64,
    sourceLimit = limit,
    clock = Date.now,
}: {
    limit?: number;
    sourceLimit?: number;
    clock?: () => number;
} = {}) => {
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

    /** Release the key when it expires, is used or the scope closes. */
    const discard = (id: string) => {
        clearTimeout(pending.get(id)?.timer);
        pending.delete(id);
    };
    const close = () => {
        for (const id of pending.keys()) discard(id);
    };

    /** Issue only after the caller has authenticated the owner and applied its request limits. */
    const issue = async (
        owner: string,
        purpose: CredentialPurpose,
        signal: AbortSignal,
        source = "",
    ) => {
        signal.throwIfAborted();
        if (pending.size >= limit) return null;

        if (sourceLimit < limit) {
            let fromSource = 0;
            for (const entry of pending.values())
                if (entry.source === source && ++fromSource >= sourceLimit)
                    return null;
        }

        const id = randomUUID();
        const key = createCredentialRecipient(purpose, id);
        const timer = setTimeout(() => discard(id), lifetimeMs).unref();
        pending.set(id, {
            owner,
            purpose,
            source,
            expiresAt: clock() + lifetimeMs,
            timer,
            key,
        });
        try {
            const { recipient } = await key;
            signal.throwIfAborted();
            return recipient;
        } catch (error) {
            discard(id);
            throw error;
        }
    };

    /** Authenticate the scope before consuming the key, then let the route validate its plaintext. */
    const open = async (
        owner: string,
        purpose: CredentialPurpose,
        envelope: z.infer<typeof credentialEnvelope>,
    ) => {
        const id = envelope.recipientId;
        const entry = pending.get(id);
        if (!entry || entry.owner !== owner || entry.purpose !== purpose)
            return { status: "expired" } as const;

        // Consume before awaiting the cryptography so only one request can use this key.
        discard(id);
        if (entry.expiresAt <= clock()) return { status: "expired" } as const;
        try {
            const recipient = await entry.key;
            return {
                status: "opened",
                value: await recipient.open(envelope),
            } as const;
        } catch {
            return { status: "invalid" } as const;
        }
    };

    return { issue, open, close };
};
