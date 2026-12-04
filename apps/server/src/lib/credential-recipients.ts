import { randomUUID } from "node:crypto";

import {
    type CredentialPurpose,
    createCredentialRecipient,
    type credentialEnvelope,
} from "@repo/shared/recovery-key-transport.ts";
import type { FastifyInstance } from "fastify";
import type { z } from "zod";

const lifetimeMs = 60_000;
const limit = 64;

/** Hold a bounded number of short-lived private keys inside the enforcing Core scope. */
export const credentialRecipients = (
    scope: FastifyInstance,
    clock = Date.now,
) => {
    const pending = new Map<
        string,
        {
            owner: string;
            purpose: CredentialPurpose;
            expiresAt: number;
            timer: NodeJS.Timeout;
            key: ReturnType<typeof createCredentialRecipient>;
        }
    >();

    /** Release the key when it expires, is used or Core stops. */
    const discard = (id: string) => {
        clearTimeout(pending.get(id)?.timer);
        pending.delete(id);
    };
    scope.addHook("onClose", async () => {
        for (const id of pending.keys()) discard(id);
    });

    /** Issue only after the caller has authenticated the owner and applied its request limits. */
    const issue = async (
        owner: string,
        purpose: CredentialPurpose,
        signal: AbortSignal,
    ) => {
        signal.throwIfAborted();
        if (pending.size >= limit) return null;

        const id = randomUUID();
        const key = createCredentialRecipient(purpose, id);
        const timer = setTimeout(() => discard(id), lifetimeMs).unref();
        pending.set(id, {
            owner,
            purpose,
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

    return { issue, open };
};
