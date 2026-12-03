"use client";

import { IconX } from "@tabler/icons-react";
import { Delimiter, TagInput as EmblorTagInput, type Tag } from "emblor";
import {
    type FocusEventHandler,
    type InputEventHandler,
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
} from "react";

/** Keep persisted values independent of the tag widget's internal identifiers. */
export function TagInput({
    id: providedId,
    name,
    value,
    onValueChange,
    onPendingChange,
    maxTags,
    maxLength,
    minLength = 1,
    required = false,
    disabled = false,
    inlineTags = true,
    placeholder = "Add a tag",
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    ref,
    onInput,
    onBlur,
}: {
    id?: string;
    name: string;
    value: string[];
    onValueChange: (value: string[]) => void;
    onPendingChange?: (pending: boolean) => void;
    maxTags: number;
    maxLength: number;
    minLength?: number;
    required?: boolean;
    disabled?: boolean;
    inlineTags?: boolean;
    placeholder?: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
    ref?: (node: HTMLInputElement | null) => void;
    onInput?: InputEventHandler<HTMLInputElement>;
    onBlur?: FocusEventHandler<HTMLInputElement>;
}) {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const [activeTagIndex, setActiveTagIndex] = useState<number | null>(null);
    const [error, setError] = useState("");
    const container = useRef<HTMLDivElement>(null);
    const focusAfterRemoval = useRef(false);
    useEffect(() => {
        if (focusAfterRemoval.current && value.length < maxTags) {
            focusAfterRemoval.current = false;
            container.current?.querySelector("input")?.focus();
        }
    }, [value, maxTags]);
    const tags = value.map((text) => ({ id: text, text }));
    const latestTags = useRef<Tag[]>(tags);
    useLayoutEffect(() => {
        latestTags.current = value.map((text) => ({ id: text, text }));
    }, [value]);
    const validate = (text: string) => {
        if (!text.trim()) return false;
        const message =
            text.trim().length < minLength
                ? `Use at least ${minLength} characters.`
                : text.trim().length > maxLength
                  ? `Use no more than ${maxLength} characters.`
                  : "";
        setError(message);
        container.current?.querySelector("input")?.setCustomValidity(message);

        return !message;
    };

    return (
        <div
            ref={(node) => {
                container.current = node;
                ref?.(node?.querySelector("input") ?? null);
            }}
            className="space-y-1"
        >
            <EmblorTagInput
                id={id}
                tags={tags}
                setTags={(next) => {
                    const updated =
                        typeof next === "function"
                            ? next(latestTags.current)
                            : next;
                    const values = [
                        ...new Set(
                            updated
                                .map((tag) => tag.text.trim())
                                .filter(Boolean),
                        ),
                    ];
                    latestTags.current = values.map((text) => ({
                        id: text,
                        text,
                    }));
                    onValueChange(values);
                }}
                activeTagIndex={activeTagIndex}
                setActiveTagIndex={(next) =>
                    setActiveTagIndex((current) => {
                        const index =
                            typeof next === "function" ? next(current) : next;

                        return index !== null &&
                            index >= 0 &&
                            index < value.length
                            ? index
                            : null;
                    })
                }
                delimiter={Delimiter.Enter}
                inlineTags={inlineTags}
                inputFieldPosition="top"
                addTagsOnBlur
                allowDuplicates={false}
                maxTags={maxTags}
                validateTag={validate}
                disabled={disabled}
                placeholder={placeholder}
                placeholderWhenFull={`Maximum ${maxTags} entries`}
                onInputChange={(text) => {
                    setActiveTagIndex(null);
                    setError("");
                    container.current
                        ?.querySelector("input")
                        ?.setCustomValidity("");
                    onPendingChange?.(text.trim().length > 0);
                }}
                onTagAdd={() => onPendingChange?.(false)}
                customTagRenderer={(tag, active) => (
                    <span
                        key={tag.id}
                        className={`relative inline-flex h-7 max-w-full items-center rounded-md border border-input bg-background ps-2 pe-7 text-xs font-medium ${active ? "ring-2 ring-ring" : ""}`}
                    >
                        <span className="truncate" title={tag.text}>
                            {tag.text}
                        </span>
                        <button
                            type="button"
                            aria-label={`Remove ${tag.text}`}
                            disabled={disabled}
                            className="absolute -inset-y-px -inset-e-px flex size-7 items-center justify-center rounded-e-md p-0 text-muted-foreground/80 transition-[color,box-shadow] outline-none hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none"
                            onClick={() => {
                                focusAfterRemoval.current = true;
                                onValueChange(
                                    value.filter((text) => text !== tag.text),
                                );
                                setActiveTagIndex(null);
                            }}
                        >
                            <IconX aria-hidden="true" className="size-3.5" />
                        </button>
                    </span>
                )}
                inputProps={{
                    name,
                    onInput,
                    ...(onBlur ? { onBlurCapture: onBlur } : {}),
                    required: required && value.length === 0,
                    minLength,
                    maxLength,
                    onKeyDownCapture: (event) => {
                        // Emblor 1.x handles these as chip shortcuts, even while editing text.
                        if (
                            event.nativeEvent.isComposing ||
                            (event.currentTarget.value.length > 0 &&
                                [
                                    "ArrowLeft",
                                    "ArrowRight",
                                    "Home",
                                    "End",
                                    "Backspace",
                                    "Delete",
                                ].includes(event.key))
                        )
                            event.stopPropagation();
                    },
                    onKeyUp: (event) =>
                        onPendingChange?.(
                            event.currentTarget.value.trim().length > 0,
                        ),
                    "aria-invalid": error ? true : invalid,
                    "aria-describedby":
                        [describedBy, error && `${id}-error`]
                            .filter(Boolean)
                            .join(" ") || undefined,
                }}
                styleClasses={
                    inlineTags
                        ? {
                              inlineTagsContainer:
                                  "border-input rounded-md bg-background shadow-xs transition-[color,box-shadow] focus-within:border-ring outline-none focus-within:ring-[3px] focus-within:ring-ring/50 p-1 gap-1",
                              input: "w-full min-w-[80px] shadow-none px-2 h-7",
                          }
                        : {
                              input: "rounded-md transition-[color,box-shadow] placeholder:text-muted-foreground/70 focus-visible:border-ring outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                              tagList: { container: "gap-1" },
                          }
                }
            />
            {error && (
                <p
                    id={`${id}-error`}
                    className="text-xs text-destructive"
                    role="alert"
                >
                    {error}
                </p>
            )}
        </div>
    );
}
