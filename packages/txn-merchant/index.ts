import { rules } from "./generated/catalogue.ts";
import { createMatcher } from "./matcher.ts";

export {
    catalogueRelease,
    catalogueVersion,
    rules,
} from "./generated/catalogue.ts";
export {
    createMatcher,
    type MatchResult,
    type TransactionInput,
} from "./matcher.ts";
export { fromRedbark } from "./redbark.ts";
export type { Rule, RuleInput } from "./schema.ts";

/** The bundled catalogue is validated and compiled once per process. */
export const matchTransaction = createMatcher(rules);
