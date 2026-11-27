import type { KeyboardEvent } from "react";

/** Leave handled keys and events from portalled controls with their originating widget. */
export const ownsPdfEditorShortcut = (
    event: KeyboardEvent<HTMLElement>,
): boolean =>
    !event.defaultPrevented &&
    event.target instanceof Node &&
    event.currentTarget.contains(event.target);

export const PDF_EDITOR_SHORTCUTS: {
    group: string;
    items: {
        keys: string[];
        label: string;
    }[];
}[] = [
    {
        group: "Document",
        items: [
            { keys: ["mod+S"], label: "Download" },
            { keys: ["mod+P"], label: "Print" },
            { keys: ["mod+F"], label: "Search" },
            { keys: ["mod+Z"], label: "Undo" },
            { keys: ["mod+shift+Z"], label: "Redo" },
        ],
    },
    {
        group: "View",
        items: [
            { keys: ["mod+="], label: "Zoom in" },
            { keys: ["mod+-"], label: "Zoom out" },
            { keys: ["mod+0"], label: "Fit page" },
            { keys: ["H"], label: "Hand tool" },
            { keys: ["V"], label: "Select tool" },
        ],
    },
    {
        group: "Editing",
        items: [
            { keys: ["Esc"], label: "Cancel tool / clear selection" },
            { keys: ["Delete"], label: "Delete selected annotations" },
            { keys: ["mod+A"], label: "Select all annotations on the page" },
        ],
    },
];
