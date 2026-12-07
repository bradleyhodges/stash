export { type ClassValue, cn } from "cnfast";
export type { LinkComponentProps } from "./link-provider";
export type { PortalContainer } from "./portal-provider";
export { resolveVariant } from "./resolve-variant";

export const capitalFirstChar = <T extends string>(str: T): Capitalize<T> =>
    (str.charAt(0).toUpperCase() + str.slice(1)) as Capitalize<T>;

export const ucFirst = capitalFirstChar;
