import locations from "./holiday-locations.json";

/** Library-supported locations, including nested regions as STATE/REGION. */
export const holidayLocations = locations;
const countries = new Map(
    locations.map((location) => [location.code, location]),
);

/** Empty location means unconfigured, never an assumed country. */
export function validHolidayLocation(country: string, region: string): boolean {
    if (!country) return !region;
    const location = countries.get(country);

    return (
        !!location &&
        (!region || location.regions.some((item) => item.code === region))
    );
}

export function holidayRegions(country: string) {
    return countries.get(country)?.regions ?? [];
}
