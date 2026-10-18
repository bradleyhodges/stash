"use client";
import type { PdfAnnotationObject } from "@embedpdf/models";
import { PdfAnnotationSubtype } from "@embedpdf/models";
import {
    type PdfEditorGlyph,
    HighlighterGlyph,
    UnderlineGlyph,
    StrikethroughGlyph,
    SquigglyGlyph,
    PenGlyph,
    BrushGlyph,
    TextGlyph,
    CalloutGlyph,
    StickyNoteGlyph,
    SquareGlyph,
    CircleGlyph,
    LineGlyph,
    ArrowGlyph,
    PolylineGlyph,
    PolygonGlyph,
    ImageGlyph,
    LinkGlyph,
    InsertTextGlyph,
    ReplaceTextGlyph,
    TextFieldGlyph,
    CheckboxGlyph,
    RadioGlyph,
    ComboboxGlyph,
    ListboxGlyph,
    EyeGlyph,
    SignatureGlyph,
    EyeOffGlyph,
    StampGlyph,
    PaperclipGlyph,
    FlagGlyph,
} from "./pdf-editor-glyphs";
import {
    type PdfEditorMode,
    type PdfEditorFeatureFlags,
} from "./pdf-editor-model";

export const PDF_EDITOR_DEFAULT_COLOR_PRESETS = [
    "#111827",
    "#e11d48",
    "#f97316",
    "#facc15",
    "#22c55e",
    "#0ea5e9",
    "#2563eb",
    "#8b5cf6",
    "#ec4899",
    "#64748b",
    "#ffffff",
];

export const PDF_EDITOR_SELECTION_COLOR = "#2563eb";

export const PDF_EDITOR_DEFAULT_STAMP_MANIFEST_URL =
    "https://cdn.jsdelivr.net/npm/@embedpdf/default-stamps/{locale}/manifest.json";

export const PDF_EDITOR_DEFAULT_SIGNATURE_FONTS_URL =
    "https://fonts.googleapis.com/css2?family=Caveat&family=Dancing+Script&family=Great+Vibes&family=Pacifico&display=swap";

export const PDF_EDITOR_SIGNATURE_FONTS: ReadonlyArray<{
    name: string;
    family: string;
}> = [
    { name: "Dancing Script", family: "'Dancing Script', cursive" },
    { name: "Great Vibes", family: "'Great Vibes', cursive" },
    { name: "Pacifico", family: "'Pacifico', cursive" },
    { name: "Caveat", family: "'Caveat', cursive" },
];

export type PdfEditorToolDefinition = {
    /** EmbedPDF annotation tool id. */
    id: string;
    label: string;
    glyph: PdfEditorGlyph;
    /** Short hint shown in the tooltip. */
    hint?: string;
};

export type PdfEditorToolGroup = {
    id: string;
    label: string;
    tools: PdfEditorToolDefinition[];
};

export const PDF_EDITOR_ANNOTATION_TOOL_GROUPS: PdfEditorToolGroup[] = [
    {
        id: "markup",
        label: "Text markup",
        tools: [
            {
                id: "highlight",
                label: "Highlight",
                glyph: HighlighterGlyph,
                hint: "Select text to highlight",
            },
            {
                id: "underline",
                label: "Underline",
                glyph: UnderlineGlyph,
                hint: "Select text to underline",
            },
            {
                id: "strikeout",
                label: "Strikethrough",
                glyph: StrikethroughGlyph,
                hint: "Select text to strike through",
            },
            {
                id: "squiggly",
                label: "Squiggly",
                glyph: SquigglyGlyph,
                hint: "Select text for a squiggly underline",
            },
        ],
    },
    {
        id: "draw",
        label: "Draw",
        tools: [
            {
                id: "ink",
                label: "Pen",
                glyph: PenGlyph,
                hint: "Draw freehand",
            },
            {
                id: "inkHighlighter",
                label: "Highlighter pen",
                glyph: BrushGlyph,
                hint: "Draw a translucent highlighter stroke",
            },
        ],
    },
    {
        id: "text",
        label: "Text",
        tools: [
            {
                id: "freeText",
                label: "Text box",
                glyph: TextGlyph,
                hint: "Click or drag to add text",
            },
            {
                id: "freeTextCallout",
                label: "Callout",
                glyph: CalloutGlyph,
                hint: "Drag to add a callout with a leader line",
            },
            {
                id: "textComment",
                label: "Sticky note",
                glyph: StickyNoteGlyph,
                hint: "Click to add a note",
            },
        ],
    },
    {
        id: "shapes",
        label: "Shapes",
        tools: [
            { id: "square", label: "Rectangle", glyph: SquareGlyph },
            { id: "circle", label: "Ellipse", glyph: CircleGlyph },
            { id: "line", label: "Line", glyph: LineGlyph },
            { id: "lineArrow", label: "Arrow", glyph: ArrowGlyph },
            {
                id: "polyline",
                label: "Polyline",
                glyph: PolylineGlyph,
                hint: "Click to add points, double-click to finish",
            },
            {
                id: "polygon",
                label: "Polygon",
                glyph: PolygonGlyph,
                hint: "Click to add points, double-click to finish",
            },
        ],
    },
    {
        id: "insert",
        label: "Insert",
        tools: [
            {
                id: "stamp",
                label: "Image",
                glyph: ImageGlyph,
                hint: "Click the page to place an image",
            },
            {
                id: "link",
                label: "Link area",
                glyph: LinkGlyph,
                hint: "Drag to add a link rectangle",
            },
            {
                id: "insertText",
                label: "Insert text mark",
                glyph: InsertTextGlyph,
                hint: "Select text to mark an insertion point",
            },
            {
                id: "replaceText",
                label: "Replace text mark",
                glyph: ReplaceTextGlyph,
                hint: "Select text to mark it for replacement",
            },
        ],
    },
];

export const PDF_EDITOR_ANNOTATION_TOOLS: PdfEditorToolDefinition[] =
    PDF_EDITOR_ANNOTATION_TOOL_GROUPS.flatMap((group) => group.tools);

export const PDF_EDITOR_FORM_TOOLS: PdfEditorToolDefinition[] = [
    {
        id: "formTextField",
        label: "Text field",
        glyph: TextFieldGlyph,
        hint: "Click or drag to add a text field",
    },
    {
        id: "formCheckbox",
        label: "Checkbox",
        glyph: CheckboxGlyph,
        hint: "Click to add a checkbox",
    },
    {
        id: "formRadioButton",
        label: "Radio button",
        glyph: RadioGlyph,
        hint: "Click to add a radio button",
    },
    {
        id: "formCombobox",
        label: "Dropdown",
        glyph: ComboboxGlyph,
        hint: "Click or drag to add a dropdown",
    },
    {
        id: "formListbox",
        label: "List box",
        glyph: ListboxGlyph,
        hint: "Click or drag to add a list box",
    },
];

export const PDF_EDITOR_MODE_OPTIONS: Array<{
    id: PdfEditorMode;
    label: string;
    glyph: PdfEditorGlyph;
    feature: keyof PdfEditorFeatureFlags | null;
}> = [
    { id: "view", label: "View", glyph: EyeGlyph, feature: null },
    { id: "annotate", label: "Annotate", glyph: PenGlyph, feature: "annotate" },
    { id: "sign", label: "Sign", glyph: SignatureGlyph, feature: "sign" },
    { id: "forms", label: "Forms", glyph: TextFieldGlyph, feature: "forms" },
    { id: "redact", label: "Redact", glyph: EyeOffGlyph, feature: "redact" },
];

export type PdfEditorAnnotationMeta = {
    label: string;
    glyph: PdfEditorGlyph;
    /** The most representative color of the annotation, if any. */
    color?: string;
};

export function getAnnotationColor(
    annotation: PdfAnnotationObject,
): string | undefined {
    const record = annotation as unknown as Record<string, unknown>;
    const candidates = [record.strokeColor, record.fontColor, record.color];
    for (const candidate of candidates) {
        if (typeof candidate === "string" && candidate.trim()) return candidate;
    }
    return undefined;
}

export function getAnnotationMeta(
    annotation: PdfAnnotationObject,
): PdfEditorAnnotationMeta {
    const color = getAnnotationColor(annotation);
    const intent = annotation.intent ?? "";
    switch (annotation.type) {
        case PdfAnnotationSubtype.HIGHLIGHT:
            return { label: "Highlight", glyph: HighlighterGlyph, color };
        case PdfAnnotationSubtype.UNDERLINE:
            return { label: "Underline", glyph: UnderlineGlyph, color };
        case PdfAnnotationSubtype.STRIKEOUT:
            return intent === "StrikeOutTextReplace"
                ? { label: "Replace text", glyph: ReplaceTextGlyph, color }
                : { label: "Strikethrough", glyph: StrikethroughGlyph, color };
        case PdfAnnotationSubtype.SQUIGGLY:
            return { label: "Squiggly", glyph: SquigglyGlyph, color };
        case PdfAnnotationSubtype.INK:
            return intent === "InkHighlight"
                ? { label: "Highlighter pen", glyph: BrushGlyph, color }
                : { label: "Ink", glyph: PenGlyph, color };
        case PdfAnnotationSubtype.SQUARE:
            return { label: "Rectangle", glyph: SquareGlyph, color };
        case PdfAnnotationSubtype.CIRCLE:
            return { label: "Ellipse", glyph: CircleGlyph, color };
        case PdfAnnotationSubtype.LINE:
            return intent === "LineArrow"
                ? { label: "Arrow", glyph: ArrowGlyph, color }
                : { label: "Line", glyph: LineGlyph, color };
        case PdfAnnotationSubtype.POLYLINE:
            return { label: "Polyline", glyph: PolylineGlyph, color };
        case PdfAnnotationSubtype.POLYGON:
            return { label: "Polygon", glyph: PolygonGlyph, color };
        case PdfAnnotationSubtype.FREETEXT:
            return intent === "FreeTextCallout"
                ? { label: "Callout", glyph: CalloutGlyph, color }
                : { label: "Text box", glyph: TextGlyph, color };
        case PdfAnnotationSubtype.TEXT:
            return { label: "Note", glyph: StickyNoteGlyph, color };
        case PdfAnnotationSubtype.STAMP:
            return { label: "Stamp", glyph: StampGlyph, color };
        case PdfAnnotationSubtype.LINK:
            return { label: "Link", glyph: LinkGlyph, color };
        case PdfAnnotationSubtype.CARET:
            return { label: "Insert text", glyph: InsertTextGlyph, color };
        case PdfAnnotationSubtype.REDACT:
            return { label: "Redaction", glyph: EyeOffGlyph, color };
        case PdfAnnotationSubtype.WIDGET:
            return { label: "Form field", glyph: TextFieldGlyph, color };
        case PdfAnnotationSubtype.FILEATTACHMENT:
            return { label: "Attachment", glyph: PaperclipGlyph, color };
        default:
            return { label: "Annotation", glyph: FlagGlyph, color };
    }
}
