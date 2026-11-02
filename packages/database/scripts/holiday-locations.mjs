import { writeFile } from "node:fs/promises";

import Holidays from "date-holidays";

// Only location labels enter client bundles; holiday rules remain server-side.
const holidays = new Holidays();
const locations = Object.entries(holidays.getCountries("en"))
    .map(([code, name]) => ({
        code,
        name,
        regions: Object.entries(holidays.getStates(code, "en") || {})
            .flatMap(([state, label]) => [
                { code: state, name: label },
                ...Object.entries(
                    holidays.getRegions(code, state, "en") || {},
                ).map(([region, regionName]) => ({
                    code: `${state}/${region}`,
                    name: `${label} / ${regionName}`,
                })),
            ])
            .sort((a, b) => a.name.localeCompare(b.name, "en")),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
await writeFile(
    new URL("../instance-config/holiday-locations.json", import.meta.url),
    `${JSON.stringify(locations, null, 2)}\n`,
);
