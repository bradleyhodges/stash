import type { InstanceConfig } from "@repo/database/instance-config/schema";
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

type SetupStatus =
    | { configured: true }
    | {
          configured: false;
          defaults: {
              currency: InstanceConfig["currency"];
              timezone: InstanceConfig["timezone"];
              holidaysCountry: InstanceConfig["country"];
              holidaysState: InstanceConfig["region"];
          };
          redbarkManaged: boolean;
          redbarkConfigured: boolean;
      };

type ProvisionOutcome = {
    created: true;
    pro: "active" | "needs_attention" | "not_requested";
};

interface SetupService {
    available: () => Promise<boolean>;
    status: () => Promise<SetupStatus>;
    validateRedbark: (
        value: string,
        signal: AbortSignal,
    ) => Promise<{ valid: true }>;
    provision: (raw: unknown, signal: AbortSignal) => Promise<ProvisionOutcome>;
}

/**
 * Coordinates first-run setup and serializes expensive anonymous writes in this process.
 *
 * @param options - Pro activation and optional setup dependency overrides.
 *
 * @returns The availability, status, validation and provisioning operations.
 */
export const createSetupService = (options: Options): SetupService => {
    const readAvailable = options.available ?? isSetupAvailable;
    const validate = options.validateRedbark ?? validateSetupRedbark;
    let checking: Promise<boolean> | undefined;
    let busy = false;

    /** Shares a pending availability check and clears the slot after either outcome. */
    const available = (): Promise<boolean> => {
        checking ??= Promise.resolve()
            .then(readAvailable)
            .finally(() => {
                checking = undefined;
            });

        return checking;
    };

    /**
     * Admits one write in this process while the database arbitrates across processes.
     *
     * @param operation - The setup operation to run if setup is still available.
     *
     * @returns The value produced by the operation.
     */
    const run = async <T>(operation: () => Promise<T>): Promise<T> => {
        if (busy) throw new SetupError("busy", 409);

        // Hold the local slot while checking availability and running the write
        busy = true;
        try {
            if (!(await available())) throw new SetupError("configured", 409);

            return await operation();
        } finally {
            busy = false;
        }
    };

    return {
        available,
        status: async (): Promise<SetupStatus> => {
            // Read setup defaults only while the instance still admits anonymous setup
            if (!(await available())) return { configured: true };

            const { getInstanceConfig } = await import(
                "@repo/database/instance-config"
            );
            const config = await getInstanceConfig();

            return {
                configured: false,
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
        validateRedbark: (value: string, signal: AbortSignal) =>
            run(async () => {
                // Reject normalization that would change a deployment-managed credential
                const managed = process.env.STASH_REDBARK_API_KEY;
                const key = await (options.redbarkKey ?? setupRedbarkKey)({
                    redbarkApiKey: value,
                });
                const normalized = await validate(key, signal);
                if (managed !== undefined && normalized !== key)
                    throw new SetupError("redbark_invalid");

                return { valid: true as const };
            }),
        provision: (raw: unknown, signal: AbortSignal) =>
            run(async (): Promise<ProvisionOutcome> => {
                // Validate the wizard payload and verify the effective credential before writes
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

                // Create the administrator and persist the validated configuration together
                signal.throwIfAborted();
                await (options.provision ?? provisionInstance)(
                    { ...input, redbarkApiKey: normalized },
                    signal,
                );

                // Report activation separately because the administrator already exists
                let pro: ProvisionOutcome["pro"] = "not_requested";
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

                return { created: true, pro };
            }),
    };
};
