import { createClient } from "@supabase/supabase-js";
import type { Database } from "../types/supabase";

/** Exercise real PostgREST query construction without a network or database dependency. */
export function fixtureClient(fetcher: typeof fetch) {
    return createClient<Database>("https://fixture.invalid", "fixture-key", {
        global: { fetch: fetcher },
        auth: { persistSession: false, autoRefreshToken: false },
    });
}
