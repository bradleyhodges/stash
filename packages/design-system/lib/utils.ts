export { type ClassValue, cn } from "cn";

export const capitalFirstChar = (str: string) =>
    str ? str[0].toUpperCase() + str.slice(1) : "";
