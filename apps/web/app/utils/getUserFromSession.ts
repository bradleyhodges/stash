import "server-only";
import type { Session } from "@repo/auth";
import { createSupabaseServiceClient } from "@repo/database";
import { roleFor } from "@repo/notifications/store";

export const getUserFromSession = async (session: Session) => {
    if (!session?.user?.id) return null;

    const supabase = await createSupabaseServiceClient();

    // Only public profile fields cross the server/client layout boundary.
    const { data, error } = await supabase
        .from("User")
        .select("id,username,name,email,image,currency,year_of_birth")
        .eq("id", session.user.id)
        .abortSignal(AbortSignal.timeout(10_000))
        .single();

    if (error && error.code !== "PGRST116") {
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
