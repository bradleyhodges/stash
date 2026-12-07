import { z } from "zod";

export const proActivationTransportMessage =
    "Open Stash over HTTPS or on localhost to activate Stash Pro.";

const licenseKeyWithDelimetersSchema = z
    .string()
    .length(29)
    .regex(
        /^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/,
    );
const licenseKeyWithoutDelimetersSchema = z
    .string()
    .length(25)
    .regex(/^[a-zA-Z0-9]+$/);

export const licenseKeySchema = z.union([
    licenseKeyWithDelimetersSchema,
    licenseKeyWithoutDelimetersSchema,
]);
