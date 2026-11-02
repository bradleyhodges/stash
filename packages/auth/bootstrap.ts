import "server-only";

import { validHolidayLocation } from "@repo/database/instance-config/location";
import { DomainError } from "@repo/database/query";
import { inTransaction, type Transaction } from "@repo/database/transaction";
import { z } from "zod";

import { hashPassword } from "./crypto";

const inputSchema = z.object({
    username: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .regex(/^[A-Za-z0-9._-]+$/),
    email: z.email().max(254),
    password: z.string().min(12).max(1024),
    country: z.string().length(2),
    region: z.string().max(100).default(""),
});

/** Provision only the first administrator, without taking over existing accounts. */
export async function bootstrapAdministrator(
    input: unknown,
    configure?: (transaction: Transaction, actor: string) => Promise<void>,
): Promise<void> {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success)
        throw new DomainError(
            "Use a valid email, a simple username, a password of at least 12 characters, and a country code",
            400,
        );
    const { username, email, password, country, region } = parsed.data;
    if (!validHolidayLocation(country, region))
        throw new DomainError(
            "Choose a supported country and state or region",
            400,
        );
    const passwordHash = await hashPassword(password);
    await inTransaction(async (tx) => {
        await tx`select pg_advisory_xact_lock(782341,2)`;
        const existing =
            await tx`select 1 from stash.user_role where role='admin' limit 1`;
        if (existing.length)
            throw new DomainError(
                "An administrator already exists; sign in with the existing account",
                409,
            );
        const users = await tx<
            { id: string }[]
        >`insert into stash."user" (id,username,email,password)
            values (stash.generate_ulid(),${username},${email},${passwordHash}) returning id`;
        await tx`insert into stash.user_role ("user",role) values (${users[0].id},'admin')`;
        const configured =
            await tx`update stash.instance_config set country=${country},region=${region},version=version+1,updated_at=now() where singleton returning singleton`;
        if (!configured.length)
            throw new DomainError(
                "Run database migrations before creating an administrator",
                503,
            );
        // First-run profile/configuration must commit with the account, or neither does.
        await configure?.(tx, users[0].id);
    });
}
