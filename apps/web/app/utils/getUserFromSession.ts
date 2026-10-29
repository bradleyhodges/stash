import "server-only";

import type { Session } from "@repo/auth";
import type { Database } from "@repo/database";
import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { userInStash } from "@repo/database/drizzle/schema";
import { roleFor } from "@repo/notifications/store";

export const getUserFromSession = async (session: Session) => {
    if (!session?.user?.id) return null;

    type Profile = Pick<
        Database["public"]["Tables"]["User"]["Row"],
        | "id"
        | "username"
        | "name"
        | "email"
        | "image"
        | "currency"
        | "year_of_birth"
    >;
    let data: Profile | null;
    try {
        data = await queryOne<Profile>(
            getDatabase(),
            sql`
            select id, username, name, email, image, currency, year_of_birth
            from ${userInStash} where id = ${session.user.id} limit 1
        `,
            AbortSignal.timeout(10_000),
        );
    } catch {
        throw new Error("User profile is temporarily unavailable");
    }

    if (!data) {
        return null;
    }

    return {
        id: data.id,
        username: data.username,
        name: data.name,
        email: data.email,
        image: data.image,
        currency: data.currency,
        year_of_birth: data.year_of_birth,
        role: await roleFor(data.id),
    };
};
export type User = NonNullable<Awaited<ReturnType<typeof getUserFromSession>>>;
