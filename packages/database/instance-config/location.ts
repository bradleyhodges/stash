import locations from "./holiday-locations.json";

export { HOLIDAY_LOCATIONS as holidayLocations };

/** Library-supported locations, including nested regions as STATE/REGION. */
const HOLIDAY_LOCATIONS = locations;

const HOLIDAY_COUNTRIES = new Map(
    locations.map((location) => [location.code, location]),
);

/** Validates a country and optional region, allowing an entirely unconfigured location. */
export const validHolidayLocation = (
    country: string,
    region: string,
): boolean => {
    if (!country) return !region;

    const location = HOLIDAY_COUNTRIES.get(country);

    return (
        !!location &&
        (!region || location.regions.some((item) => item.code === region))
    );
};

type HolidayRegion = (typeof locations)[number]["regions"][number];

export const holidayRegions = (country: string): HolidayRegion[] =>
    HOLIDAY_COUNTRIES.get(country)?.regions ?? [];
