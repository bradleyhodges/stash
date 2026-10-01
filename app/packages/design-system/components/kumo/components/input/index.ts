// Re-export InputGroup from its new dedicated directory so that the subpath
// `@cloudflare/kumo/components/input` continues to resolve InputGroup.
export {
    InputGroup,
    KUMO_INPUT_GROUP_DEFAULT_VARIANTS,
    KUMO_INPUT_GROUP_VARIANTS,
} from "../input-group";
export { Input, type InputProps, inputVariants } from "./input";
export { InputArea, type InputAreaProps, Textarea } from "./input-area";

// Backward-compatible type aliases — the old `input-group.tsx` exported these
// names. External consumers importing from `@cloudflare/kumo/components/input`
// may reference them, so we keep the aliases to avoid breaking type imports.

/**
 * @deprecated `focusMode` is no longer a public prop — it is auto-detected by
 * `InputGroup` based on its children. This type will be removed in a future
 * major version.
 */
export type KumoInputGroupFocusMode = "container" | "individual";

/**
 * @deprecated `focusMode` is no longer a public prop — it is auto-detected by
 * `InputGroup` based on its children. Use `InputGroupRootProps` from
 * `@cloudflare/kumo` instead. This type will be removed in a future major
 * version.
 */
export interface KumoInputGroupVariantsProps {
    focusMode?: KumoInputGroupFocusMode;
}
