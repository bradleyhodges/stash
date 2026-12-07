import { z } from "zod";

const PRO_ACTIVATION_TRANSPORT_MESSAGE =
    "Open Stash over HTTPS or on localhost to activate Stash Pro.";

const DELIMITED_LICENSE_KEY_SCHEMA = z
    .string()
    .length(29)
    .regex(
        /^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/,
    );

const COMPACT_LICENSE_KEY_SCHEMA = z
    .string()
    .length(25)
    .regex(/^[a-zA-Z0-9]+$/);

export { PRO_ACTIVATION_TRANSPORT_MESSAGE as proActivationTransportMessage };

/** Accept a product key with or without its display separators. */
export const licenseKeySchema = z.union([
    DELIMITED_LICENSE_KEY_SCHEMA,
    COMPACT_LICENSE_KEY_SCHEMA,
]);
