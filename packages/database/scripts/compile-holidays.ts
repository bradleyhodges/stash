import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import dayjs from "dayjs";
import type { Database } from "../index";

interface PublicHoliday {
    id: number;
    date: string;
    name: string;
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
            .from("public_holiday")
            .select("id,date,name")
            .is("deleted_at", null)
            .order("name", { ascending: true });

        if (error) throw error;

        const holidays: PublicHoliday[] = (data ?? []).map((row) => ({
            id: row.id,
            date: dayjs(row.date).format(),
            name: row.name,
        }));

        // Split the holidays into years
        const years = holidays.reduce(
            (acc, holiday) => {
                const year = dayjs(holiday.date).year();
                if (!acc[year]) {
                    acc[year] = [];
                }
                acc[year].push(holiday);
                return acc;
            },
            {} as Record<string, PublicHoliday[]>,
        );

        // Order the holidays in each year by date
        for (const year in years) {
            years[year].sort((a, b) => {
                return dayjs(a.date).diff(dayjs(b.date), "day");
            });
        }

        // Generate minified TypeScript content
        const tsContent = `export type PublicHoliday = {
    id: number;
    date: string;
    name: string;
};

export const holidays = ${JSON.stringify(years)} as Record<string, PublicHoliday[]>;`;

        // Resolve output path ../../static/suburbs.ts relative to this script
        const __dirname = path.dirname(fileURLToPath(import.meta.url));
        const outPath = path.resolve(__dirname, "../static/holidays.ts");

        // Ensure directory exists
        await mkdir(path.dirname(outPath), { recursive: true });

        // Write file
        await writeFile(outPath, tsContent);

        console.log(`✅  Wrote ${holidays.length} holidays to ${outPath}`);
    } catch (err) {
        console.error("❌  Failed to compile holidays:", err);
        process.exit(1);
    }
})();
