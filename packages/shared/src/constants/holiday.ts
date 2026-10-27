import holidays from "date-holidays";

const hd = new holidays();

export const HOLIDAYS_COUNTRIES = hd.getCountries();
export const HOLIDAYS_COUNTRIES_CODES = Object.keys(HOLIDAYS_COUNTRIES);
