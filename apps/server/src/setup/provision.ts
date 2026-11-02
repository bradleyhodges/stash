import { validHolidayLocation } from "@repo/database/instance-config/location";
import {
    configEnvironmentName,
    type InstanceConfigKey,
    type InstanceConfigPatch,
} from "@repo/database/instance-config/schema";
import { transactionClient } from "@repo/database/transaction";
import { type SetupInput, setupInputSchema } from "@repo/setup/schema";

import { SetupError } from "./errors.js";

/** Existing accounts close anonymous setup even when a legacy completion flag is unset. */
export async function isSetupAvailable(): Promise<boolean> {
    const [row] = await transactionClient()<{ available: boolean }[]>`
        select not coalesce(is_setup_complete,false)
            and not exists(select 1 from stash."user" limit 1) as available
        from stash.instance_config where singleton`;
    if (!row) throw new SetupError("unavailable", 503);

    return row.available;
}

/** Select effective setup credentials without letting submitted values override deployment settings. */
export async function setupRedbarkKey(
    input: Pick<SetupInput, "redbarkApiKey">,
): Promise<string> {
    const overridden = process.env.STASH_REDBARK_API_KEY;
    if (overridden !== undefined || !input.redbarkApiKey.trim()) {
        const { getInstanceConfig } = await import(
            "@repo/database/instance-config"
        );

        return (await getInstanceConfig()).redbark_api_key;
    }

    return input.redbarkApiKey;
}

/** Atomically create the first administrator, profile and encrypted instance settings. */
export async function provisionInstance(
    raw: unknown,
    signal: AbortSignal,
): Promise<void> {
    const result = setupInputSchema.safeParse(raw);
    if (!result.success) throw new SetupError("invalid_input");
    const input = result.data;
    if (!validHolidayLocation(input.holidaysCountry, input.holidaysState))
        throw new SetupError("invalid_input");
    signal.throwIfAborted();
    if (!(await isSetupAvailable())) throw new SetupError("configured", 409);
    const { bootstrapAdministrator } = await import("@repo/auth/bootstrap");
    const { invalidateInstanceConfig, saveInstanceConfigInTransaction } =
        await import("@repo/database/instance-config");
    await bootstrapAdministrator(
        {
            username: input.username,
            email: input.email,
            password: input.password,
            country: input.holidaysCountry,
            region: input.holidaysState,
        },
        async (sql, actor) => {
            signal.throwIfAborted();
            const [row] = await sql<
                { version: number; complete: boolean; other_users: boolean }[]
            >`
            select version,coalesce(is_setup_complete,false) as complete,
                exists(select 1 from stash."user" where id<>${actor} limit 1) as other_users
            from stash.instance_config where singleton for update`;
            if (!row || row.complete || row.other_users)
                throw new SetupError("configured", 409);
            const manual = input.servicesMode === "manual";
            const values: InstanceConfigPatch["values"] = {
                country: input.holidaysCountry,
                region: input.holidaysState,
                currency: input.currency,
                timezone: input.timezone,
                redbark_api_key: input.redbarkApiKey,
                coinmarketcap_api_key: manual
                    ? input.manualServices.coinmarketcapApiKey
                    : "",
                is_coinmarketcap_api_enabled:
                    manual && !!input.manualServices.coinmarketcapApiKey,
                goldapi_api_key: manual
                    ? input.manualServices.goldapiApiKey
                    : "",
                is_goldapi_api_enabled:
                    manual && !!input.manualServices.goldapiApiKey,
                openai_api_key: manual ? input.manualServices.openaiApiKey : "",
                is_openai_api_enabled:
                    manual && !!input.manualServices.openaiApiKey,
                is_setup_complete: true,
            };
            for (const key of Object.keys(values) as InstanceConfigKey[]) {
                if (process.env[configEnvironmentName(key)] !== undefined)
                    delete values[key];
            }
            await saveInstanceConfigInTransaction(sql, actor, {
                version: Number(row.version),
                values,
            });
            await sql`update stash."user" set name=${input.name},currency=${input.currency},year_of_birth=${input.yearOfBirth} where id=${actor}`;
            signal.throwIfAborted();
        },
    );
    invalidateInstanceConfig();
}
