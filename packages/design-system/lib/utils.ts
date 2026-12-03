export { type ClassValue, cn } from "cnfast";

export const capitalFirstChar = (str: string) =>
    str ? str[0].toUpperCase() + str.slice(1) : "";
