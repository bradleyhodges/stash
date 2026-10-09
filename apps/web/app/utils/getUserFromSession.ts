import type { Session } from "@repo/auth";
import { createSupabaseServiceClient, type Database } from "@repo/database";

export const getUserFromSession = async (session: Session) => {
    if (!session) return null;

    // Initialise a new Supabase client
    const supabase = await createSupabaseServiceClient();

    // Get the user from the session
    const { data, error } = await supabase
        .from("User")
        .select("*")
        .eq("email", session?.user.email ?? "")
        .single();

    if (error && error.code !== "PGRST116") {
        throw `Error getting user from session: ${error.message}`;
    }

    if (!data) {
        return null;
    }

    return data;
};
export type User = Database["public"]["Tables"]["User"]["Row"];
