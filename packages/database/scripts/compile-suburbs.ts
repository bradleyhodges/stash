import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../index";

interface Suburb {
    id: number;
    name: string;
    postcode: string;
}

(async () => {
    try {
        // Create a Supabase client using the shared helper
        const supabase = await createClient<Database>(
            "https://sdskdvynfxqttymleajc.supabase.co",
            "<ENTER_SUPABASE_SECRET_KEY_HERE>",
        );

        // Fetch suburbs (id, name, postcode)
        const { data, error } = await supabase
            .from("suburb")
            .select("id,name,postcode")
            .is("deleted_at", null)
            .order("name", { ascending: true });

        if (error) throw error;

        const suburbs: Suburb[] = (data ?? []).map((row) => ({
            id: row.id,
            name: row.name,
            postcode: row.postcode,
        }));

        // Generate minified TypeScript content
        const tsContent = `export type Suburb = {
    id: number;
    name: string;
    postcode: string;
};

export const suburbs = ${JSON.stringify(suburbs)} as Suburb[];`;

        // Resolve output path ../../static/suburbs.ts relative to this script
        const __dirname = path.dirname(fileURLToPath(import.meta.url));
        const outPath = path.resolve(__dirname, "../static/suburbs.ts");

        // Ensure directory exists
        await mkdir(path.dirname(outPath), { recursive: true });

        // Write file
        await writeFile(outPath, tsContent);

        console.log(`✅  Wrote ${suburbs.length} suburbs to ${outPath}`);
    } catch (err) {
        console.error("❌  Failed to compile suburbs:", err);
        process.exit(1);
    }
})();
