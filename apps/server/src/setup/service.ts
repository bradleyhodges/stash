import { setupInputSchema } from "@repo/setup/schema";

import type { createProService } from "../services/pro/service.js";
import { SetupError } from "./errors.js";
import {
    isSetupAvailable,
    provisionInstance,
    setupRedbarkKey,
} from "./provision.js";
import { validateSetupRedbark } from "./redbark.js";

interface Options {
    pro: Pick<ReturnType<typeof createProService>, "activate">;
    available?: typeof isSetupAvailable;
    provision?: typeof provisionInstance;
    validateRedbark?: typeof validateSetupRedbark;
    redbarkKey?: typeof setupRedbarkKey;
}

/** Bound expensive anonymous setup work; database locking still arbitrates across processes. */
export function createSetupService(options: Options) {
    const readAvailable = options.available ?? isSetupAvailable;
    let checking: Promise<boolean> | undefined;
    const available = () => {
        checking ??= Promise.resolve()
            .then(readAvailable)
            .finally(() => {
                checking = undefined;
            });

        return checking;
    };
    const validate = options.validateRedbark ?? validateSetupRedbark;
    let busy = false;
    async function run<T>(operation: () => Promise<T>) {
        if (busy) throw new SetupError("busy", 409);
        busy = true;
        try {
            if (!(await available())) throw new SetupError("configured", 409);

            return await operation();
        } finally {
            busy = false;
        }
    }

    return {
        available,
        async status() {
            if (!(await available())) return { configured: true as const };
            const { getInstanceConfig } = await import(
                "@repo/database/instance-config"
            );
            const config = await getInstanceConfig();

            return {
                configured: false as const,
                defaults: {
                    currency: config.currency,
                    timezone: config.timezone,
                    holidaysCountry: config.country,
                    holidaysState: config.region,
                },
                redbarkManaged: process.env.STASH_REDBARK_API_KEY !== undefined,
                redbarkConfigured: !!config.redbark_api_key,
            };
        },
        validateRedbark(value: string, signal: AbortSignal) {
            return run(async () => {
                const managed = process.env.STASH_REDBARK_API_KEY;
                const key = await (options.redbarkKey ?? setupRedbarkKey)({
                    redbarkApiKey: value,
                });
                const normalized = await validate(key, signal);
                if (managed !== undefined && normalized !== key)
                    throw new SetupError("redbark_invalid");

                return { valid: true as const };
            });
        },
        provision(raw: unknown, signal: AbortSignal) {
            return run(async () => {
                const result = setupInputSchema.safeParse(raw);
                if (!result.success) throw new SetupError("invalid_input");
                const input = result.data;
                const key = await (options.redbarkKey ?? setupRedbarkKey)(
                    input,
                );
                const normalized = await validate(key, signal);
                if (
                    process.env.STASH_REDBARK_API_KEY !== undefined &&
                    normalized !== key
                )
                    throw new SetupError("redbark_invalid");
                signal.throwIfAborted();
                await (options.provision ?? provisionInstance)(
                    { ...input, redbarkApiKey: normalized },
                    signal,
                );
                // The administrator exists now. A provider outage must not pretend account creation rolled back.
                let pro: "active" | "needs_attention" | "not_requested" =
                    "not_requested";
                if (input.servicesMode === "stash-pro") {
                    try {
                        signal.throwIfAborted();
                        await options.pro.activate(
                            input.stashProProductKey,
                            signal,
                        );
                        pro = "active";
                    } catch {
                        pro = "needs_attention";
                    }
                }

                return { created: true as const, pro };
            });
        },
    };
}
