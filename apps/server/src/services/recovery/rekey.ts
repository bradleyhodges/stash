import { createEncryption } from "@repo/crypto/encryption";
import { secretConfigKeys } from "@repo/database/instance-config/schema";
import { createCredentialRekeyer } from "@repo/database/recovery/credentials";

import type { RecoveryDataRow } from "./reconstruct.js";

/** Rekey only known credential columns; every envelope must authenticate its original row owner. */
export const recoveryCredentialTransform = (
    sourceKey: string,
    destinationKey: string,
) => {
    const rekey = createCredentialRekeyer(
        createEncryption(sourceKey),
        createEncryption(destinationKey),
    );
    return async (
        table: string,
        row: RecoveryDataRow,
        signal: AbortSignal,
    ): Promise<RecoveryDataRow> => {
        signal.throwIfAborted();
        const next = { ...row };
        if (table === "instance_config") {
            for (const key of secretConfigKeys)
                if (key in next)
                    next[key] = rekey(next[key], {
                        kind: "instance-config",
                        key,
                    });
        }
        const field = {
            user_preferences: { column: "stripe_api_key", kind: "stripe" },
            notification_preference: {
                column: "discord_webhook",
                kind: "discord",
            },
            push_subscription: { column: "subscription", kind: "push" },
        } as const;
        if (table in field) {
            const entry = field[table as keyof typeof field];
            if (entry.column in next) {
                if (!row.user)
                    throw new Error("Recovery credential owner is missing");
                next[entry.column] = rekey(next[entry.column], {
                    kind: entry.kind,
                    user: row.user,
                });
            }
        }
        return next;
    };
};
