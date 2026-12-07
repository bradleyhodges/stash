export { type ClassValue, cn } from "cnfast";

export const capitalFirstChar = <T extends string>(str: T): Capitalize<T> =>
    (str.charAt(0).toUpperCase() + str.slice(1)) as Capitalize<T>;
export const ucFirst = capitalFirstChar; // Alias for capitalFirstChar

export * from "./link-provider";
export * from "./portal-provider";
export * from "./resolve-variant";
