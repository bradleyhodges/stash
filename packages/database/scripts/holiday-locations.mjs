import { writeFile } from "node:fs/promises";
import Holidays from "date-holidays";

const SETUP_COUNTRIES_URL = new URL(
    "../instance-config/setup-countries.json",
    import.meta.url,
);

const CATALOGUE_URL = new URL(
    "../instance-config/holiday-locations.json",
    import.meta.url,
);

// Keep stored preference IDs when the rules library changes only their letter case
const PERSISTED_REGION_CODES = new Map([
    ["CK:AITUTAKI", "Aitutaki"],
    ["CK:ATIU", "Atiu"],
    ["CK:MANGAIA", "Mangaia"],
    ["CK:MANIHIKI", "Manihiki"],
    ["CK:MITIARO", "Mitiaro"],
    ["CK:PALMERSTON", "Palmerston"],
    ["CK:PENRHYN", "Penrhyn"],
    ["CK:PUKAPUKA", "Pukapuka"],
    ["CK:RAKAHANGA", "Rakahanga"],
    ["CK:RAROTONGA", "Rarotonga"],
    ["NZ:CAN/TIMARU", "CAN/Timaru"],
    ["NZ:WTC/BULLER", "WTC/Buller"],
]);

const regionCode = (country, region) =>
    PERSISTED_REGION_CODES.get(`${country}:${region}`) ?? region;

// Include location labels in the client catalogue while keeping holiday rules server-side
const holidays = new Holidays();
const locations = Object.entries(holidays.getCountries("en"))
    .map(([code, name]) => ({
        code,
        name,
        regions: Object.entries(holidays.getStates(code, "en") || {})
            .flatMap(([state, label]) => [
                { code: regionCode(code, state), name: label },
                ...Object.entries(
                    holidays.getRegions(code, state, "en") || {},
                ).map(([region, regionName]) => ({
                    code: regionCode(code, `${state}/${region}`),
                    name: `${label} / ${regionName}`,
                })),
            ])
            .sort((a, b) => a.name.localeCompare(b.name, "en")),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
// Setup displays the library's default labels, including their native languages
await writeFile(
    SETUP_COUNTRIES_URL,
    `${JSON.stringify(holidays.getCountries(), null, 4)}\n`,
);

await writeFile(CATALOGUE_URL, `${JSON.stringify(locations, null, 4)}\n`);
