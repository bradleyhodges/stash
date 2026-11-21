"use client";

import {
    type DocxBorderContext,
    type DocxBorderPreset,
    type DocxDocumentTheme,
    type DocxEditorController,
    DocxEditorViewer,
    type ParagraphStyleDefinition,
    paragraphLetterheadFloatSideAtNodeIndex,
    useDocxBorders,
    useDocxComments,
    useDocxDocumentTheme,
    useDocxEditor,
    useDocxLineSpacing,
    useDocxPageLayout,
    useDocxParagraphStyles,
    useDocxTrackChanges,
    useDocxViewerThumbnails,
} from "@extend-ai/react-docx";
import { ColorPicker } from "@repo/design-system/components/extend/document-color-picker";
import {
    PreviewCard,
    PreviewCardContent,
    PreviewCardTrigger,
} from "@repo/design-system/components/extend/document-preview-card";
import { DocumentScrollArea } from "@repo/design-system/components/extend/document-scroll-area";
import {
    DocumentViewerThumbnailSidebar,
    useElementWidth,
    useInlineThumbnailSidebar,
} from "@repo/design-system/components/extend/document-viewer-sidebar";
import {
    createDocxCommentCardRenderer,
    createDocxTrackedChangeCardRenderer,
} from "@repo/design-system/components/extend/docx-annotation-card";
import { FileThumbnail } from "@repo/design-system/components/extend/file-thumbnail";
import { useDocumentFile } from "@repo/design-system/components/extend/use-document-source";
import { Button } from "@repo/design-system/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { Input } from "@repo/design-system/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@repo/design-system/components/ui/select";
import { Separator } from "@repo/design-system/components/ui/separator";
import {
    ToggleGroup,
    ToggleGroupItem,
} from "@repo/design-system/components/ui/toggle-group";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@repo/design-system/components/ui/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconAlignCenter,
    IconAlignJustified,
    IconAlignLeft,
    IconAlignRight,
    IconArrowBackUp,
    IconArrowDownRight,
    IconArrowForwardUp,
    IconArrowUpRight,
    IconBold,
    IconBorderAll,
    IconBorderBottom,
    IconBorderHorizontal,
    IconBorderInner,
    IconBorderLeft,
    IconBorderNone,
    IconBorderRight,
    IconBorderTop,
    IconBorderVertical,
    IconCircleMinus,
    IconCirclePlusFilled,
    IconColumns3,
    IconDownload,
    IconFileDiff,
    IconHighlight,
    IconItalic,
    IconLayoutColumns,
    IconLayoutSidebar,
    IconLink,
    IconListNumbers,
    IconLoader2,
    IconMessage,
    IconMinus,
    IconMoon,
    IconPencilOff,
    IconPhotoPlus,
    IconStrikethrough,
    IconSubscript,
    IconSun,
    IconSuperscript,
    IconTable,
    IconTextColor,
    IconUnderline,
    IconUpload,
} from "@tabler/icons-react";
import * as React from "react";

function ArrowExpandDiagonal01Glyph(props: InlineRegistryIconProps) {
    return <IconArrowDownRight {...props} />;
}
function ArrowExpandDiagonal02Glyph(props: InlineRegistryIconProps) {
    return <IconArrowUpRight {...props} />;
}
function BorderAll01Glyph(props: InlineRegistryIconProps) {
    return <IconBorderAll {...props} />;
}
function BorderBottom01Glyph(props: InlineRegistryIconProps) {
    return <IconBorderBottom {...props} />;
}
function BorderHorizontalGlyph(props: InlineRegistryIconProps) {
    return <IconBorderHorizontal {...props} />;
}
function BorderInnerGlyph(props: InlineRegistryIconProps) {
    return <IconBorderInner {...props} />;
}
function BorderLeft01Glyph(props: InlineRegistryIconProps) {
    return <IconBorderLeft {...props} />;
}
function BorderNone01Glyph(props: InlineRegistryIconProps) {
    return <IconBorderNone {...props} />;
}
function BorderRight01Glyph(props: InlineRegistryIconProps) {
    return <IconBorderRight {...props} />;
}
function BorderTop01Glyph(props: InlineRegistryIconProps) {
    return <IconBorderTop {...props} />;
}
function BorderVerticalGlyph(props: InlineRegistryIconProps) {
    return <IconBorderVertical {...props} />;
}
function LineGlyph(props: InlineRegistryIconProps) {
    return <IconMinus {...props} />;
}
function Moon02Glyph(props: InlineRegistryIconProps) {
    return <IconMoon {...props} />;
}
function Sun03Glyph(props: InlineRegistryIconProps) {
    return <IconSun {...props} />;
}
function TextColorGlyph(props: InlineRegistryIconProps) {
    return <IconTextColor {...props} />;
}
const DOCX_MIME_TYPE =
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const DOCX_LOADING_INDICATOR_DELAY_MS = 300;
const DOCX_THUMBNAIL_WIDTH = 92;
const DOCX_EDITOR_DEFAULT_ZOOM_SCALE = 100;
const ZOOM_OPTIONS = [50, 75, 90, 100, 110, 125, 150, 175, 200] as const;
const FONT_FAMILIES = [
    "Calibri",
    "Arial",
    "Times New Roman",
    "Georgia",
    "Helvetica",
    "Courier New",
] as const;
const FONT_SIZE_OPTIONS = [
    8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48,
] as const;
const LINE_SPACING_OPTIONS = [1, 1.15, 1.2, 1.5, 2, 2.5, 3] as const;
const FALLBACK_PARAGRAPH_STYLE_OPTIONS = [
    { id: "Normal", name: "Body" },
    { id: "Heading1", name: "Heading 1" },
    { id: "Heading2", name: "Heading 2" },
    { id: "Heading3", name: "Heading 3" },
] as const;
const HIGHLIGHT_COLORS = [
    { label: "Yellow", value: "yellow", color: "#fff59d" },
    { label: "Green", value: "green", color: "#bbf7d0" },
    { label: "Cyan", value: "cyan", color: "#a5f3fc" },
    { label: "Magenta", value: "magenta", color: "#f5d0fe" },
    { label: "Red", value: "red", color: "#fecaca" },
    { label: "Blue", value: "blue", color: "#bfdbfe" },
] as const;
const HIGHLIGHT_PREVIEW_COLORS: Record<string, string> = {
    black: "#111827",
    white: "#ffffff",
    ...Object.fromEntries(
        HIGHLIGHT_COLORS.map((option) => [option.value, option.color]),
    ),
};
const DOCX_PADDING_WARNING_TEXT = "a style property during rerender";
const DEFAULT_HEADING_PREVIEW_RUN_STYLES: Partial<
    Record<
        NonNullable<ParagraphStyleDefinition["headingLevel"]>,
        NonNullable<ParagraphStyleDefinition["runStyle"]>
    >
> = {
    1: {
        fontFamily: "Calibri Light",
        fontSizePt: 16,
        bold: true,
        color: "#2f5496",
    },
    2: {
        fontFamily: "Calibri Light",
        fontSizePt: 13,
        bold: true,
        color: "#2f5496",
    },
    3: {
        fontFamily: "Calibri",
        fontSizePt: 12,
        bold: true,
        color: "#1f3763",
    },
    4: {
        fontFamily: "Calibri",
        fontSizePt: 11,
        bold: true,
        color: "#1f3763",
    },
    5: {
        fontFamily: "Calibri",
        fontSizePt: 11,
        bold: true,
        color: "#1f3763",
    },
    6: {
        fontFamily: "Calibri",
        fontSizePt: 11,
        bold: true,
        color: "#1f3763",
    },
};
interface UploadedDocxFile {
    file: File;
    identity: string;
}
interface BorderControlOption {
    id: DocxBorderPreset;
    label: string;
    contexts?: DocxBorderContext[];
    separatorBefore?: boolean;
}
type DocxFontToggleValue =
    | "bold"
    | "italic"
    | "underline"
    | "strike"
    | "superscript"
    | "subscript";
const BORDER_CONTROL_OPTIONS: BorderControlOption[] = [
    { id: "bottom", label: "Bottom Border" },
    { id: "top", label: "Top Border" },
    { id: "left", label: "Left Border" },
    { id: "right", label: "Right Border" },
    { id: "none", label: "No Border", separatorBefore: true },
    { id: "all", label: "All Borders" },
    { id: "outside", label: "Outside Borders" },
    { id: "inside", label: "Inside Borders", contexts: ["table"] },
    {
        id: "inside-horizontal",
        label: "Inside Horizontal Border",
        contexts: ["table"],
    },
    {
        id: "inside-vertical",
        label: "Inside Vertical Border",
        contexts: ["table"],
    },
    {
        id: "diagonal-down",
        label: "Diagonal Down Border",
        contexts: ["table"],
        separatorBefore: true,
    },
    { id: "diagonal-up", label: "Diagonal Up Border", contexts: ["table"] },
    { id: "horizontal-line", label: "Horizontal Line", separatorBefore: true },
];
function borderControlOptionIcon(optionId: DocxBorderPreset) {
    switch (optionId) {
        case "bottom":
            return BorderBottom01Glyph;
        case "top":
            return BorderTop01Glyph;
        case "left":
            return BorderLeft01Glyph;
        case "right":
            return BorderRight01Glyph;
        case "none":
            return BorderNone01Glyph;
        case "inside":
            return BorderInnerGlyph;
        case "inside-horizontal":
            return BorderHorizontalGlyph;
        case "inside-vertical":
            return BorderVerticalGlyph;
        case "diagonal-down":
            return ArrowExpandDiagonal01Glyph;
        case "diagonal-up":
            return ArrowExpandDiagonal02Glyph;
        case "horizontal-line":
            return LineGlyph;
        default:
            return BorderAll01Glyph;
    }
}
function formatDocumentName(fileName: string | undefined, url: string) {
    if (fileName?.trim()) return fileName;
    const pathname = url.split("?")[0] ?? "";
    const rawName = pathname.split("/").pop() ?? "document.docx";
    try {
        return decodeURIComponent(rawName);
    } catch {
        return rawName;
    }
}
function getNextZoomScale(currentZoomScale: number, direction: 1 | -1) {
    const currentIndex = ZOOM_OPTIONS.indexOf(
        currentZoomScale as (typeof ZOOM_OPTIONS)[number],
    );
    let fallbackIndex = -1;
    if (direction > 0) {
        fallbackIndex = ZOOM_OPTIONS.findIndex(
            (value) => value > currentZoomScale,
        );
    } else {
        for (let index = ZOOM_OPTIONS.length - 1; index >= 0; index -= 1) {
            if (ZOOM_OPTIONS[index] < currentZoomScale) {
                fallbackIndex = index;
                break;
            }
        }
    }
    const resolvedIndex = currentIndex >= 0 ? currentIndex : fallbackIndex;
    if (resolvedIndex < 0) return currentZoomScale;
    const nextIndex = Math.min(
        Math.max(resolvedIndex + direction, 0),
        ZOOM_OPTIONS.length - 1,
    );

    return ZOOM_OPTIONS[nextIndex] ?? currentZoomScale;
}
function normalizeDocxZoomScale(value: number | undefined): number {
    return typeof value === "number" &&
        ZOOM_OPTIONS.includes(value as (typeof ZOOM_OPTIONS)[number])
        ? value
        : DOCX_EDITOR_DEFAULT_ZOOM_SCALE;
}
function useDelayedLoadingIndicator(isLoading: boolean, delayMs: number) {
    const [showSpinner, setShowSpinner] = React.useState(false);
    const [previousIsLoading, setPreviousIsLoading] = React.useState(isLoading);
    if (previousIsLoading !== isLoading) {
        setPreviousIsLoading(isLoading);
        setShowSpinner(false);
    }
    React.useEffect(() => {
        if (!isLoading) return;
        const timeoutId = window.setTimeout(() => {
            setShowSpinner(true);
        }, delayMs);

        return () => window.clearTimeout(timeoutId);
    }, [delayMs, isLoading]);

    return isLoading && showSpinner;
}
function isDocxPaddingWarning(args: unknown[]) {
    return (
        typeof args[0] === "string" &&
        args[0].includes(DOCX_PADDING_WARNING_TEXT) &&
        args.some((arg) => String(arg).includes("padding"))
    );
}
function useSuppressDocxPaddingWarning(enabled: boolean) {
    React.useEffect(() => {
        if (!enabled) return;
        const originalConsoleError = console.error;
        console.error = (...args: unknown[]) => {
            if (isDocxPaddingWarning(args)) return;
            originalConsoleError(...args);
        };

        return () => {
            console.error = originalConsoleError;
        };
    }, [enabled]);
}
function normalizeHexColor(value?: string, fallback = "#111827") {
    if (!value) return fallback;
    const trimmed = value.trim();
    const threeDigit = /^#([0-9a-f]{3})$/i.exec(trimmed);
    if (threeDigit?.[1]) {
        const [red, green, blue] = threeDigit[1].split("");

        return `#${red}${red}${green}${green}${blue}${blue}`.toLowerCase();
    }
    const sixDigit = /^#([0-9a-f]{6})$/i.exec(trimmed);
    if (sixDigit?.[1]) {
        return `#${sixDigit[1].toLowerCase()}`;
    }

    return fallback;
}
function inferParagraphStyleHeadingLevel(value?: string) {
    if (!value) return undefined;
    const match = /(?:^|[\s_-])(?:heading|h)\s*([1-6])(?:$|[\s_-])/i.exec(
        value,
    );
    const level = match?.[1] ? Number(match[1]) : NaN;

    return level >= 1 && level <= 6
        ? (level as 1 | 2 | 3 | 4 | 5 | 6)
        : undefined;
}
function resolveParagraphStyleHeadingLevel(option?: ParagraphStyleDefinition) {
    if (
        Number.isFinite(option?.headingLevel) &&
        option?.headingLevel &&
        option.headingLevel >= 1 &&
        option.headingLevel <= 6
    ) {
        return option.headingLevel;
    }

    return (
        inferParagraphStyleHeadingLevel(option?.id) ??
        inferParagraphStyleHeadingLevel(option?.name)
    );
}
function resolveParagraphStyleRunPreview(option?: ParagraphStyleDefinition) {
    if (!option) return undefined;
    const headingLevel = resolveParagraphStyleHeadingLevel(option);
    const headingRunStyle = headingLevel
        ? DEFAULT_HEADING_PREVIEW_RUN_STYLES[headingLevel]
        : undefined;

    return headingRunStyle
        ? {
              ...headingRunStyle,
              ...(option.runStyle ?? {}),
          }
        : option.runStyle;
}
function resolveHighlightPreview(value?: string) {
    if (!value) return undefined;
    const normalized = value.trim().toLowerCase();
    if (!normalized) return undefined;
    const hex = normalizeHexColor(normalized, "");
    if (hex) return hex;

    return HIGHLIGHT_PREVIEW_COLORS[normalized];
}
function themedPreviewColor(
    color: string | undefined,
    documentTheme: DocxDocumentTheme,
) {
    if (documentTheme !== "dark") return color;
    if (!color) return "#f3f4f6";
    const normalized = color.trim().toLowerCase();
    if (
        normalized === "#000" ||
        normalized === "#000000" ||
        normalized === "#111111" ||
        normalized === "#111827" ||
        normalized === "black" ||
        normalized === "rgb(0,0,0)" ||
        normalized === "rgb(0, 0, 0)"
    ) {
        return "#f3f4f6";
    }

    return color;
}
function paragraphStylePreviewStyle(
    option: ParagraphStyleDefinition,
    documentTheme: DocxDocumentTheme,
): React.CSSProperties {
    const runStyle = resolveParagraphStyleRunPreview(option);
    const textDecoration = [
        runStyle?.underline ? "underline" : "",
        runStyle?.strike ? "line-through" : "",
    ]
        .filter(Boolean)
        .join(" ");

    return {
        textAlign: option.align ?? "left",
        fontFamily: runStyle?.fontFamily,
        fontSize: runStyle?.fontSizePt ? `${runStyle.fontSizePt}pt` : "11pt",
        fontWeight:
            runStyle?.bold !== undefined
                ? runStyle.bold
                    ? 700
                    : 400
                : undefined,
        fontStyle: runStyle?.italic ? "italic" : undefined,
        textDecoration: textDecoration || undefined,
        color:
            runStyle?.color !== undefined
                ? themedPreviewColor(
                      normalizeHexColor(runStyle.color),
                      documentTheme,
                  )
                : undefined,
        backgroundColor: resolveHighlightPreview(runStyle?.highlight),
        lineHeight: 1,
        whiteSpace: "pre-wrap",
    };
}
function parseToolbarSectionColumns(sectionPropertiesXml?: string):
    | {
          count: number;
          gapPx: number;
      }
    | undefined {
    if (!sectionPropertiesXml) return undefined;
    const columnsTag = /<w:cols\b[^>]*\/?>/i.exec(sectionPropertiesXml)?.[0];
    if (!columnsTag) return undefined;
    const countRaw = /\bw:num="(\d+)"/i.exec(columnsTag)?.[1];
    const count = countRaw ? Number(countRaw) : 1;
    if (!Number.isFinite(count) || count <= 1) return undefined;
    const gapRaw = /\bw:space="(\d+)"/i.exec(columnsTag)?.[1];
    const gapTwips = gapRaw ? Number(gapRaw) : 720;
    const gapPx = Math.max(0, Math.round((gapTwips * 96) / 1440));

    return {
        count: Math.max(2, Math.round(count)),
        gapPx,
    };
}
function ToolbarTooltip({
    label,
    children,
}: {
    label: string;
    children: React.ReactNode;
}) {
    return (
        <Tooltip>
            <TooltipTrigger
                render={<span className="inline-flex">{children}</span>}
            ></TooltipTrigger>
            <TooltipContent side="bottom">{label}</TooltipContent>
        </Tooltip>
    );
}
function EditorLoadingSurface({
    showSpinner = true,
}: {
    showSpinner?: boolean;
}) {
    return (
        <div className="grid h-full min-h-52 place-items-center bg-transparent">
            {showSpinner ? <InlineSpinner className="size-4" /> : null}
        </div>
    );
}
function ToolbarIconButton({
    active,
    children,
    label,
    ...props
}: React.ComponentProps<typeof Button> & {
    active?: boolean;
    label: string;
}) {
    return (
        <ToolbarTooltip label={label}>
            <Button
                type="button"
                variant={active ? "secondary" : "ghost"}
                size="icon-sm"
                aria-label={label}
                data-pressed={active ? "" : undefined}
                {...props}
            >
                {children}
            </Button>
        </ToolbarTooltip>
    );
}
function ToolbarSeparator() {
    return (
        <Separator orientation="vertical" className="mx-1 h-4 self-center" />
    );
}
function DocxSidebarThumbnail({
    canvasRef,
    displayFileName,
    hasError,
    isActive,
    isLoading,
    pageNumber,
    pixelHeightPx,
    pixelWidthPx,
    previewAspectRatio,
}: {
    canvasRef: React.RefCallback<HTMLCanvasElement>;
    displayFileName: string;
    hasError: boolean;
    isActive: boolean;
    isLoading: boolean;
    pageNumber: number;
    pixelHeightPx: number;
    pixelWidthPx: number;
    previewAspectRatio: number;
}) {
    return (
        <FileThumbnail
            file={{
                name: `${displayFileName} page ${pageNumber}`,
                type: DOCX_MIME_TYPE,
            }}
            previewAspectRatio={previewAspectRatio}
            previewClassName="rounded-md bg-white"
            previewContent={
                <canvas
                    ref={canvasRef}
                    width={pixelWidthPx}
                    height={pixelHeightPx}
                    className="size-full! bg-white object-cover object-top"
                />
            }
            isLoading={isLoading}
            hasError={hasError}
            className={cn(
                "w-23 rounded-md border-0 shadow-xs ring-0 transition-shadow duration-150",
                isActive && "shadow-sm",
            )}
        />
    );
}
function ParagraphStylePreviewCard({
    documentTheme,
    option,
}: {
    documentTheme: DocxDocumentTheme;
    option: ParagraphStyleDefinition;
}) {
    const surfaceStyle: React.CSSProperties =
        documentTheme === "dark"
            ? {
                  backgroundColor: "#111827",
                  borderColor: "#374151",
                  color: "#f3f4f6",
              }
            : {
                  backgroundColor: "#ffffff",
                  borderColor: "#d4d4d8",
                  color: "#111827",
              };
    const secondaryTextColor = documentTheme === "dark" ? "#9ca3af" : "#6b7280";

    return (
        <div className="w-65 p-3">
            <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                Style Preview
            </p>
            <div className="mt-2 rounded-sm border p-2.5" style={surfaceStyle}>
                <p style={paragraphStylePreviewStyle(option, documentTheme)}>
                    {option.name}
                </p>
                <p
                    className="mt-1 text-[11px]"
                    style={{
                        color: secondaryTextColor,
                        textAlign: option.align ?? "left",
                    }}
                >
                    The quick brown fox jumps over the lazy dog.
                </p>
            </div>
        </div>
    );
}
function DocxEditorToolbar({
    activePage,
    controlsDisabled,
    editor,
    isReadOnly,
    onImageUploadClick,
    onIsDarkChange,
    onIsReadOnlyChange,
    onOpenLinkEditor,
    onToggleSidebar,
    onUploadClick,
    pageCount,
    setZoomScale,
    showNightRenderToggle,
    zoomScale,
}: {
    activePage: number;
    controlsDisabled: boolean;
    editor: DocxEditorController;
    isReadOnly: boolean;
    onImageUploadClick: () => void;
    onIsDarkChange: (checked: boolean) => void;
    onIsReadOnlyChange: (checked: boolean) => void;
    onOpenLinkEditor: () => void;
    onToggleSidebar: () => void;
    onUploadClick: () => void;
    pageCount: number;
    setZoomScale: React.Dispatch<React.SetStateAction<number>>;
    showNightRenderToggle: boolean;
    zoomScale: number;
}) {
    const { documentTheme, setDocumentTheme } = useDocxDocumentTheme(editor);
    const { layout: pageLayout } = useDocxPageLayout(editor);
    const { paragraphStyles, selectedParagraphStyleId, setParagraphStyle } =
        useDocxParagraphStyles(editor);
    const { lineSpacing, setLineSpacing } = useDocxLineSpacing(editor);
    const { borderContext, activeBorderPresets, applyBorderPreset } =
        useDocxBorders(editor);
    const { showTrackedChanges, setShowTrackedChanges } =
        useDocxTrackChanges(editor);
    const { showComments, setShowComments } = useDocxComments(editor);
    const selectedRunStyle = editor.selectedRunStyle;
    const selectedParagraph = editor.selectedParagraph;
    const paragraphStyleOptions: ParagraphStyleDefinition[] =
        paragraphStyles.length > 0
            ? paragraphStyles
            : [...FALLBACK_PARAGRAPH_STYLE_OPTIONS];
    const selectedParagraphStyleValue =
        selectedParagraphStyleId ??
        paragraphStyleOptions.find((option) => "isDefault" in option)?.id ??
        paragraphStyleOptions[0]?.id ??
        "Normal";
    const [paragraphStylePreviewId, setParagraphStylePreviewId] =
        React.useState<string | null>(null);
    const selectedLineSpacingValue = React.useMemo(() => {
        const current = Number.isFinite(lineSpacing.multiple)
            ? lineSpacing.multiple
            : 1;
        const nearest = LINE_SPACING_OPTIONS.reduce((closest, candidate) => {
            return Math.abs(candidate - current) < Math.abs(closest - current)
                ? candidate
                : closest;
        }, LINE_SPACING_OPTIONS[0]);

        return String(nearest);
    }, [lineSpacing.multiple]);
    const textColorValue = normalizeHexColor(selectedRunStyle?.color);
    const highlightColor =
        HIGHLIGHT_COLORS.find(
            (option) => option.value === selectedRunStyle?.highlight,
        )?.color ?? "#fff59d";
    const { activeColumns } = resolveDocxToolbarColumns({ editor, pageLayout });
    const activeBorderControlOptions = BORDER_CONTROL_OPTIONS.filter(
        (option) => activeBorderPresets[option.id],
    );
    const borderTriggerLabel =
        activeBorderControlOptions.length === 1
            ? activeBorderControlOptions[0].label
            : "Borders";
    const borderTriggerIcon = React.createElement(
        borderControlOptionIcon(
            activeBorderControlOptions.length === 1
                ? activeBorderControlOptions[0].id
                : "all",
        ),
        { className: "size-4" },
    );
    const canEdit = !controlsDisabled && !isReadOnly;
    const canZoomIn = zoomScale < ZOOM_OPTIONS[ZOOM_OPTIONS.length - 1];
    const canZoomOut = zoomScale > ZOOM_OPTIONS[0];
    const { fontToggleValues, preserveTextSelection, applyFontToggleValues } =
        useDocxFontCommands({ selectedRunStyle, editor });

    return (
        <div className="bg-background">
            <TooltipProvider>
                <DocxDocumentCommands
                    controlsDisabled={controlsDisabled}
                    onToggleSidebar={onToggleSidebar}
                    pageCount={pageCount}
                    activePage={activePage}
                    showNightRenderToggle={showNightRenderToggle}
                    documentTheme={documentTheme}
                    setDocumentTheme={setDocumentTheme}
                    onIsDarkChange={onIsDarkChange}
                    showTrackedChanges={showTrackedChanges}
                    setShowTrackedChanges={setShowTrackedChanges}
                    showComments={showComments}
                    setShowComments={setShowComments}
                    isReadOnly={isReadOnly}
                    onIsReadOnlyChange={onIsReadOnlyChange}
                    editor={editor}
                    onUploadClick={onUploadClick}
                />

                <div className="flex min-h-12 flex-wrap items-center gap-2 border-b px-3 py-2">
                    <div className="flex shrink-0 items-center gap-1">
                        <ToolbarIconButton
                            label="Undo"
                            disabled={!editor.canUndo || isReadOnly}
                            onClick={editor.undo}
                        >
                            <IconArrowBackUp className="size-4" />
                        </ToolbarIconButton>
                        <ToolbarIconButton
                            label="Redo"
                            disabled={!editor.canRedo || isReadOnly}
                            onClick={editor.redo}
                        >
                            <IconArrowForwardUp className="size-4" />
                        </ToolbarIconButton>
                    </div>

                    <ToolbarSeparator />

                    <DocxParagraphStylePicker
                        selectedParagraphStyleValue={
                            selectedParagraphStyleValue
                        }
                        setParagraphStylePreviewId={setParagraphStylePreviewId}
                        setParagraphStyle={setParagraphStyle}
                        canEdit={canEdit}
                        paragraphStyleOptions={paragraphStyleOptions}
                        paragraphStylePreviewId={paragraphStylePreviewId}
                        documentTheme={documentTheme}
                    />

                    <DocxFontFamilyPicker
                        selectedRunStyle={selectedRunStyle}
                        editor={editor}
                        canEdit={canEdit}
                    />

                    <DocxFontSizePicker
                        selectedRunStyle={selectedRunStyle}
                        editor={editor}
                        canEdit={canEdit}
                    />

                    <DocxLineSpacingPicker
                        selectedLineSpacingValue={selectedLineSpacingValue}
                        setLineSpacing={setLineSpacing}
                        canEdit={canEdit}
                    />

                    <ToolbarSeparator />

                    <DocxFontStyleCommands
                        canEdit={canEdit}
                        fontToggleValues={fontToggleValues}
                        preserveTextSelection={preserveTextSelection}
                        applyFontToggleValues={applyFontToggleValues}
                    />

                    <ToolbarSeparator />

                    <DocxColorCommands
                        textColorValue={textColorValue}
                        canEdit={canEdit}
                        preserveTextSelection={preserveTextSelection}
                        editor={editor}
                        highlightColor={highlightColor}
                        selectedRunStyle={selectedRunStyle}
                        onOpenLinkEditor={onOpenLinkEditor}
                    />

                    <ToolbarSeparator />

                    <DocxAlignmentCommands
                        selectedParagraph={selectedParagraph}
                        canEdit={canEdit}
                        preserveTextSelection={preserveTextSelection}
                        editor={editor}
                    />

                    <ToolbarSeparator />

                    <div className="flex shrink-0 items-center gap-1">
                        <ToolbarIconButton
                            label="Bulleted list"
                            active={editor.hasUnorderedList}
                            disabled={!canEdit}
                            onMouseDown={preserveTextSelection}
                            onPointerDown={preserveTextSelection}
                            onClick={() => editor.toggleList("unordered")}
                        >
                            <IconLayoutColumns className="size-4" />
                        </ToolbarIconButton>
                        <ToolbarIconButton
                            label="Numbered list"
                            active={editor.hasOrderedList}
                            disabled={!canEdit}
                            onMouseDown={preserveTextSelection}
                            onPointerDown={preserveTextSelection}
                            onClick={() => editor.toggleList("ordered")}
                        >
                            <IconListNumbers className="size-4" />
                        </ToolbarIconButton>
                    </div>

                    <ToolbarSeparator />

                    <DocxBorderCommands
                        canEdit={canEdit}
                        borderTriggerIcon={borderTriggerIcon}
                        borderTriggerLabel={borderTriggerLabel}
                        borderContext={borderContext}
                        activeBorderPresets={activeBorderPresets}
                        applyBorderPreset={applyBorderPreset}
                    />

                    <ToolbarSeparator />

                    <DocxColumnsCommands
                        canEdit={canEdit}
                        onImageUploadClick={onImageUploadClick}
                        editor={editor}
                        activeColumns={activeColumns}
                    />

                    <ToolbarSeparator />

                    <DocxZoomCommands
                        controlsDisabled={controlsDisabled}
                        canZoomOut={canZoomOut}
                        setZoomScale={setZoomScale}
                        zoomScale={zoomScale}
                        canZoomIn={canZoomIn}
                    />
                </div>
            </TooltipProvider>
        </div>
    );
}
export function DocxEditorPreview({
    className,
    defaultZoomScale = DOCX_EDITOR_DEFAULT_ZOOM_SCALE,
    fileName,
    isDark,
    onIsDarkChange,
    src,
}: {
    className?: string;
    defaultZoomScale?: number;
    fileName?: string;
    isDark: boolean;
    onIsDarkChange: (isDark: boolean) => void;
    src?: string;
}) {
    return (
        <DocxEditorContent
            key={src}
            className={className}
            defaultZoomScale={defaultZoomScale}
            effectiveIsDark={isDark}
            fileName={fileName}
            setIsDark={onIsDarkChange}
            shouldRenderNightMode
            url={src}
        />
    );
}
function DocxEditorContent({
    className,
    defaultZoomScale,
    effectiveIsDark,
    fileName,
    setIsDark,
    shouldRenderNightMode,
    url,
}: {
    className?: string;
    defaultZoomScale?: number;
    effectiveIsDark: boolean;
    fileName?: string;
    setIsDark: (checked: boolean) => void;
    shouldRenderNightMode: boolean;
    url?: string;
}) {
    const fileInputRef = React.useRef<HTMLInputElement>(null);
    const imageInputRef = React.useRef<HTMLInputElement>(null);
    const viewportRef = React.useRef<HTMLDivElement | null>(null);
    const [viewportElement, setViewportElement] =
        React.useState<HTMLDivElement | null>(null);
    const [viewerShellRef, viewerShellWidth] =
        useElementWidth<HTMLDivElement>();
    const [uploadedDocxFile, setUploadedDocxFile] =
        React.useState<UploadedDocxFile | null>(null);
    const [activePage, setActivePage] = React.useState(1);
    const [sidebarOpen, setSidebarOpen] = React.useState(false);
    const resolvedDefaultZoomScale = normalizeDocxZoomScale(defaultZoomScale);
    const [zoomScale, setZoomScale] = React.useState<number>(
        resolvedDefaultZoomScale,
    );
    const [loadError, setLoadError] = React.useState<string>();
    const [isLoadingDocument, setIsLoadingDocument] = React.useState(
        Boolean(url),
    );
    const [isReadOnly, setIsReadOnly] = React.useState(false);
    const [linkEditorOpen, setLinkEditorOpen] = React.useState(false);
    const [linkDraft, setLinkDraft] = React.useState("");
    const viewerBackgroundColor =
        "color-mix(in oklab, var(--muted) 40%, transparent)";
    const displayFileName = React.useMemo(
        () =>
            uploadedDocxFile?.file.name ??
            (url
                ? formatDocumentName(fileName, url)
                : (fileName ?? "document.docx")),
        [fileName, uploadedDocxFile?.file.name, url],
    );
    const [initialDocumentTheme] = React.useState<DocxDocumentTheme>(() =>
        effectiveIsDark ? "dark" : "light",
    );
    const editorOptions = React.useMemo(
        () => ({
            initialDocumentTheme,
            initialFileName: displayFileName,
        }),
        [displayFileName, initialDocumentTheme],
    );
    const editor = useDocxEditor(editorOptions);
    const { layout: pageLayout } = useDocxPageLayout(editor);
    const { importDocxFile, setDocumentTheme, status } = editor;
    const [reportedPageCount, setReportedPageCount] = React.useState(0);
    const thumbnailEditor = React.useMemo<DocxEditorController>(
        () => ({
            ...editor,
            totalPages: Math.max(editor.totalPages, reportedPageCount),
        }),
        [editor, reportedPageCount],
    );
    const thumbnailOptions = React.useMemo(
        () => ({
            pixelRatio: 2,
            resolution: {
                maxHeight: DOCX_THUMBNAIL_WIDTH * 1.35,
                maxWidth: DOCX_THUMBNAIL_WIDTH,
            },
        }),
        [],
    );
    const { thumbnails } = useDocxViewerThumbnails(
        thumbnailEditor,
        thumbnailOptions,
    );
    const shouldShowDocumentSpinner = useDelayedLoadingIndicator(
        isLoadingDocument,
        DOCX_LOADING_INDICATOR_DELAY_MS,
    );
    const loadingState = (
        <EditorLoadingSurface showSpinner={shouldShowDocumentSpinner} />
    );
    const renderTrackedChangeCard = React.useMemo(
        () => createDocxTrackedChangeCardRenderer(editor.documentTheme),
        [editor.documentTheme],
    );
    const renderCommentCard = React.useMemo(
        () => createDocxCommentCardRenderer(editor.documentTheme),
        [editor.documentTheme],
    );
    const hasDocument = Boolean(url || uploadedDocxFile);
    const sidebarInline = useInlineThumbnailSidebar(viewerShellWidth);
    const pageCount = getDocxEditorPageCount(
        hasDocument,
        isLoadingDocument,
        loadError,
        reportedPageCount,
        editor.totalPages,
    );
    const controlsDisabled =
        !hasDocument || isLoadingDocument || Boolean(loadError);
    const thumbnailSidebarOpen = Boolean(
        sidebarOpen && (pageCount || isLoadingDocument),
    );
    const handlePageCountChange = React.useCallback((nextPageCount: number) => {
        setReportedPageCount(Math.max(1, Math.round(nextPageCount || 1)));
    }, []);
    const setViewportRef = React.useCallback(
        (element: HTMLDivElement | null) => {
            viewportRef.current = element;
            setViewportElement(element);
        },
        [],
    );
    const pageVirtualization = React.useMemo(
        () => ({
            enabled: true,
            overscan: 1,
            scrollElement: viewportElement,
            zoomScale: zoomScale / 100,
        }),
        [viewportElement, zoomScale],
    );
    useSuppressDocxPaddingWarning(!isLoadingDocument && !loadError);
    const [previousDefaultZoom, setPreviousDefaultZoom] = React.useState(
        resolvedDefaultZoomScale,
    );
    if (previousDefaultZoom !== resolvedDefaultZoomScale) {
        setPreviousDefaultZoom(resolvedDefaultZoomScale);
        setZoomScale(resolvedDefaultZoomScale);
        setActivePage(1);
    }
    React.useEffect(() => {
        viewportRef.current?.scrollTo({ top: 0, left: 0 });
    }, [resolvedDefaultZoomScale, url]);
    React.useEffect(() => {
        setDocumentTheme(effectiveIsDark ? "dark" : "light");
    }, [effectiveIsDark, setDocumentTheme]);
    const [previousStatus, setPreviousStatus] = React.useState(status);
    if (previousStatus !== status) {
        setPreviousStatus(status);
        if (
            status.startsWith("Failed to load file") ||
            status === "Only .docx files are supported"
        ) {
            setLoadError(status);
            setIsLoadingDocument(false);
        }
    }
    useDocxEditorDocumentImport({
        uploadedDocxFile,
        url,
        displayFileName,
        setIsLoadingDocument,
        setLoadError,
        importDocxFile,
        setActivePage,
        viewportRef,
    });
    const { scrollToPage } = useDocxEditorViewportNavigation({
        viewportRef,
        pageCount,
        setActivePage,
        pageLayout,
        zoomScale,
    });
    async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        setZoomScale(resolvedDefaultZoomScale);
        setActivePage(1);
        setReportedPageCount(0);
        setIsLoadingDocument(true);
        setLoadError(undefined);
        setUploadedDocxFile({
            file,
            identity: `${file.name}-${file.size}-${file.lastModified}`,
        });
    }
    async function handleImageUpload(
        event: React.ChangeEvent<HTMLInputElement>,
    ) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        await editor.insertImageFile(file);
    }
    function openLinkEditor() {
        setLinkDraft(editor.selectedLink ?? "");
        setLinkEditorOpen(true);
    }
    function applyLink() {
        editor.setLink(linkDraft.trim() || undefined);
        setLinkEditorOpen(false);
    }

    return (
        <div
            className={cn(
                "flex h-180 min-h-0 flex-col overflow-hidden bg-background",
                className,
            )}
        >
            <input
                ref={fileInputRef}
                type="file"
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={handleUpload}
            />
            <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageUpload}
            />
            <DocxEditorToolbar
                activePage={activePage}
                controlsDisabled={controlsDisabled}
                editor={editor}
                isReadOnly={isReadOnly}
                onImageUploadClick={() => imageInputRef.current?.click()}
                onIsDarkChange={setIsDark}
                onIsReadOnlyChange={setIsReadOnly}
                onOpenLinkEditor={openLinkEditor}
                onToggleSidebar={() => setSidebarOpen((open) => !open)}
                onUploadClick={() => fileInputRef.current?.click()}
                pageCount={pageCount}
                setZoomScale={setZoomScale}
                showNightRenderToggle={shouldRenderNightMode}
                zoomScale={zoomScale}
            />
            <div
                ref={viewerShellRef}
                className="relative flex min-h-0 flex-1 overflow-hidden bg-muted/30"
            >
                {linkEditorOpen ? (
                    <DocxLinkEditor
                        linkDraft={linkDraft}
                        setLinkDraft={setLinkDraft}
                        applyLink={applyLink}
                        setLinkEditorOpen={setLinkEditorOpen}
                        editor={editor}
                    />
                ) : null}
                <DocxEditorThumbnailSidebar
                    sidebarInline={sidebarInline}
                    thumbnailSidebarOpen={thumbnailSidebarOpen}
                    isLoadingDocument={isLoadingDocument}
                    thumbnails={thumbnails}
                    pageCount={pageCount}
                    activePage={activePage}
                    scrollToPage={scrollToPage}
                    displayFileName={displayFileName}
                />
                <DocxEditorDocumentSurface
                    viewerBackgroundColor={viewerBackgroundColor}
                    setViewportRef={setViewportRef}
                    url={url}
                    uploadedDocxFile={uploadedDocxFile}
                    fileInputRef={fileInputRef}
                    loadError={loadError}
                    isLoadingDocument={isLoadingDocument}
                    loadingState={loadingState}
                    editor={editor}
                    zoomScale={zoomScale}
                    isReadOnly={isReadOnly}
                    renderTrackedChangeCard={renderTrackedChangeCard}
                    renderCommentCard={renderCommentCard}
                    pageVirtualization={pageVirtualization}
                    handlePageCountChange={handlePageCountChange}
                />
            </div>
        </div>
    );
}
type InlineRegistryIconProps = Omit<
    React.ComponentProps<"svg">,
    "children" | "strokeWidth"
> & { strokeWidth?: number };
function InlineSpinner({ className, ...props }: InlineRegistryIconProps) {
    return (
        <IconLoader2
            role="status"
            aria-label="Loading"
            className={cn("size-4 animate-spin", className)}
            {...props}
        />
    );
}

interface DocxEditorDocumentSurfaceProps {
    viewerBackgroundColor: "color-mix(in oklab, var(--muted) 40%, transparent)";
    setViewportRef: (element: HTMLDivElement | null) => void;
    url: string | undefined;
    uploadedDocxFile: UploadedDocxFile | null;
    fileInputRef: React.RefObject<HTMLInputElement | null>;
    loadError: string | undefined;
    isLoadingDocument: boolean;
    loadingState: React.JSX.Element;
    editor: DocxEditorController;
    zoomScale: number;
    isReadOnly: boolean;
    renderTrackedChangeCard: ({
        change,
        formattedDate,
        kindLabel,
        snippet,
        style,
    }: import("@extend-ai/react-docx").DocxTrackedChangeCardRenderProps) => React.JSX.Element;
    renderCommentCard: ({
        comment,
        formattedDate,
        snippet,
        style,
    }: import("@extend-ai/react-docx").DocxCommentCardRenderProps) => React.JSX.Element;
    pageVirtualization: {
        enabled: boolean;
        overscan: number;
        scrollElement: HTMLDivElement | null;
        zoomScale: number;
    };
    handlePageCountChange: (nextPageCount: number) => void;
}
function DocxEditorDocumentSurface({
    viewerBackgroundColor,
    setViewportRef,
    url,
    uploadedDocxFile,
    fileInputRef,
    loadError,
    isLoadingDocument,
    loadingState,
    editor,
    zoomScale,
    isReadOnly,
    renderTrackedChangeCard,
    renderCommentCard,
    pageVirtualization,
    handlePageCountChange,
}: DocxEditorDocumentSurfaceProps) {
    return (
        <DocumentScrollArea
            className="min-h-0 flex-1"
            style={{ backgroundColor: viewerBackgroundColor }}
            viewportClassName="overscroll-contain p-4"
            viewportRef={setViewportRef}
        >
            {!url && !uploadedDocxFile ? (
                <div className="grid h-full min-h-96 place-items-center p-6 text-center">
                    <div className="max-w-md rounded-lg border bg-background p-4 text-sm shadow-xs">
                        <div className="font-medium">Upload a DOCX to edit</div>
                        <div className="mt-1 text-muted-foreground">
                            Pass a DOCX URL with the <code>src</code> prop or
                            upload a file.
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-4"
                            onClick={() => fileInputRef.current?.click()}
                        >
                            <IconUpload className="size-4" />
                            Upload DOCX
                        </Button>
                    </div>
                </div>
            ) : loadError ? (
                <div className="grid h-full min-h-96 place-items-center p-6 text-center">
                    <div className="max-w-md rounded-lg border bg-background p-4 text-sm text-destructive shadow-xs">
                        <div className="font-medium">Unable to edit DOCX</div>
                        <div className="mt-1 text-muted-foreground">
                            {loadError}
                        </div>
                    </div>
                </div>
            ) : isLoadingDocument ? (
                loadingState
            ) : (
                <DocxEditablePages
                    editor={editor}
                    zoomScale={zoomScale}
                    isReadOnly={isReadOnly}
                    renderTrackedChangeCard={renderTrackedChangeCard}
                    renderCommentCard={renderCommentCard}
                    loadingState={loadingState}
                    viewerBackgroundColor={viewerBackgroundColor}
                    pageVirtualization={pageVirtualization}
                    handlePageCountChange={handlePageCountChange}
                />
            )}
        </DocumentScrollArea>
    );
}

interface DocxEditorThumbnailSidebarProps {
    sidebarInline: boolean;
    thumbnailSidebarOpen: boolean;
    isLoadingDocument: boolean;
    thumbnails: import("@extend-ai/react-docx").DocxPageThumbnailItem[];
    pageCount: number;
    activePage: number;
    scrollToPage: (pageNumber: number) => void;
    displayFileName: string;
}
function DocxEditorThumbnailSidebar({
    sidebarInline,
    thumbnailSidebarOpen,
    isLoadingDocument,
    thumbnails,
    pageCount,
    activePage,
    scrollToPage,
    displayFileName,
}: DocxEditorThumbnailSidebarProps) {
    return (
        <DocumentViewerThumbnailSidebar
            inline={sidebarInline}
            open={thumbnailSidebarOpen}
        >
            <DocumentScrollArea
                className="h-full"
                scrollFade
                viewportClassName="overscroll-contain"
            >
                <div className="p-4">
                    {isLoadingDocument ? (
                        <>
                            <div className="mx-auto h-28 w-20 overflow-hidden rounded-md bg-background shadow-xs">
                                <div className="h-full animate-pulse bg-muted" />
                            </div>
                            <div className="mx-auto mt-3 h-3 w-10 rounded-full bg-muted" />
                        </>
                    ) : (
                        <div className="flex flex-col items-center gap-3">
                            {thumbnails
                                .slice(0, pageCount || 0)
                                .map((thumbnail) => (
                                    <Button
                                        key={thumbnail.pageIndex}
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className={cn(
                                            "h-auto! w-full flex-col items-center gap-2 p-2 text-xs shadow-none hover:bg-sidebar-accent",
                                            thumbnail.pageNumber ===
                                                activePage &&
                                                "bg-sidebar-accent text-foreground",
                                            thumbnail.pageNumber !==
                                                activePage &&
                                                "text-muted-foreground",
                                        )}
                                        onFocus={(event) =>
                                            event.currentTarget.blur()
                                        }
                                        onClick={() =>
                                            scrollToPage(thumbnail.pageNumber)
                                        }
                                    >
                                        <DocxSidebarThumbnail
                                            canvasRef={thumbnail.canvasRef}
                                            displayFileName={displayFileName}
                                            hasError={
                                                thumbnail.status === "error"
                                            }
                                            isActive={
                                                thumbnail.pageNumber ===
                                                activePage
                                            }
                                            isLoading={
                                                !thumbnail.isMounted &&
                                                thumbnail.status !== "ready" &&
                                                thumbnail.status !== "error"
                                            }
                                            pageNumber={thumbnail.pageNumber}
                                            pixelHeightPx={
                                                thumbnail.pixelHeightPx
                                            }
                                            pixelWidthPx={
                                                thumbnail.pixelWidthPx
                                            }
                                            previewAspectRatio={
                                                thumbnail.aspectRatio
                                            }
                                        />
                                        {thumbnail.pageNumber}
                                    </Button>
                                ))}
                        </div>
                    )}
                </div>
            </DocumentScrollArea>
        </DocumentViewerThumbnailSidebar>
    );
}

interface DocxZoomCommandsProps {
    controlsDisabled: boolean;
    canZoomOut: boolean;
    setZoomScale: React.Dispatch<React.SetStateAction<number>>;
    zoomScale: number;
    canZoomIn: boolean;
}
function DocxZoomCommands({
    controlsDisabled,
    canZoomOut,
    setZoomScale,
    zoomScale,
    canZoomIn,
}: DocxZoomCommandsProps) {
    return (
        <div className="ml-auto flex flex-none items-center gap-1">
            <ToolbarIconButton
                label="Zoom out"
                disabled={controlsDisabled || !canZoomOut}
                onClick={() =>
                    setZoomScale((currentZoomScale) =>
                        getNextZoomScale(currentZoomScale, -1),
                    )
                }
            >
                <IconCircleMinus className="size-4" />
            </ToolbarIconButton>
            <Select
                value={zoomScale.toString()}
                onValueChange={(value) => setZoomScale(Number(value))}
                disabled={controlsDisabled}
                modal={false}
            >
                <SelectTrigger
                    size="sm"
                    className="w-21 min-w-21"
                    aria-label="Zoom level"
                >
                    <SelectValue>{Math.round(zoomScale)}%</SelectValue>
                </SelectTrigger>
                <SelectContent
                    align="end"
                    alignItemWithTrigger={false}
                    className="z-40"
                >
                    {ZOOM_OPTIONS.map((value) => (
                        <SelectItem key={value} value={value.toString()}>
                            {value}%
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <ToolbarIconButton
                label="Zoom in"
                disabled={controlsDisabled || !canZoomIn}
                onClick={() =>
                    setZoomScale((currentZoomScale) =>
                        getNextZoomScale(currentZoomScale, 1),
                    )
                }
            >
                <IconCirclePlusFilled className="size-4" />
            </ToolbarIconButton>
        </div>
    );
}

interface DocxColumnsCommandsProps {
    canEdit: boolean;
    onImageUploadClick: () => void;
    editor: DocxEditorController;
    activeColumns: { count: number; gapPx: number } | undefined;
}
function DocxColumnsCommands({
    canEdit,
    onImageUploadClick,
    editor,
    activeColumns,
}: DocxColumnsCommandsProps) {
    return (
        <div className="flex shrink-0 items-center gap-1">
            <ToolbarIconButton
                label="Insert image"
                disabled={!canEdit}
                onClick={onImageUploadClick}
            >
                <IconPhotoPlus className="size-4" />
            </ToolbarIconButton>
            <ToolbarIconButton
                label="Insert table"
                disabled={!canEdit}
                onClick={editor.insertTable}
            >
                <IconTable className="size-4" />
            </ToolbarIconButton>
            <ToolbarTooltip label="Section columns">
                <div className="flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground">
                    <IconColumns3 className="size-4" />
                    {activeColumns ? `${activeColumns.count} cols` : "1 col"}
                </div>
            </ToolbarTooltip>
        </div>
    );
}

interface DocxBorderCommandsProps {
    canEdit: boolean;
    borderTriggerIcon: React.FunctionComponentElement<InlineRegistryIconProps>;
    borderTriggerLabel: string;
    borderContext: DocxBorderContext;
    activeBorderPresets: import("@extend-ai/react-docx").DocxBorderPresetState;
    applyBorderPreset: (preset: DocxBorderPreset) => void;
}
function DocxBorderCommands({
    canEdit,
    borderTriggerIcon,
    borderTriggerLabel,
    borderContext,
    activeBorderPresets,
    applyBorderPreset,
}: DocxBorderCommandsProps) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={!canEdit}
                        className="h-7 gap-1 px-2 shadow-none"
                    >
                        {borderTriggerIcon}
                        {borderTriggerLabel}
                    </Button>
                }
            ></DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="z-40 w-56">
                {BORDER_CONTROL_OPTIONS.map((option) => {
                    const enabledForContext =
                        !option.contexts ||
                        option.contexts.includes(borderContext);
                    const BorderOptionIcon = borderControlOptionIcon(option.id);

                    return (
                        <React.Fragment key={option.id}>
                            {option.separatorBefore ? (
                                <DropdownMenuSeparator />
                            ) : null}
                            <DropdownMenuCheckboxItem
                                checked={activeBorderPresets[option.id]}
                                disabled={!enabledForContext}
                                onCheckedChange={() => {
                                    if (enabledForContext) {
                                        applyBorderPreset(option.id);
                                    }
                                }}
                            >
                                <BorderOptionIcon className="size-4 text-muted-foreground" />
                                {option.label}
                            </DropdownMenuCheckboxItem>
                        </React.Fragment>
                    );
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

interface DocxColorCommandsProps {
    textColorValue: string;
    canEdit: boolean;
    preserveTextSelection: (
        event: React.MouseEvent<HTMLElement> | React.PointerEvent<HTMLElement>,
    ) => void;
    editor: DocxEditorController;
    highlightColor:
        | "#fff59d"
        | "#bbf7d0"
        | "#a5f3fc"
        | "#f5d0fe"
        | "#fecaca"
        | "#bfdbfe";
    selectedRunStyle: import("@extend-ai/react-docx").TextStyle | undefined;
    onOpenLinkEditor: () => void;
}
function DocxColorCommands({
    textColorValue,
    canEdit,
    preserveTextSelection,
    editor,
    highlightColor,
    selectedRunStyle,
    onOpenLinkEditor,
}: DocxColorCommandsProps) {
    return (
        <div className="flex shrink-0 items-center gap-1">
            <ColorPicker
                label="Text color"
                icon={TextColorGlyph}
                color={textColorValue}
                disabled={!canEdit}
                onTriggerMouseDown={preserveTextSelection}
                onTriggerPointerDown={preserveTextSelection}
                onChange={(color) =>
                    editor.setTextColor(normalizeHexColor(color))
                }
            />
            <DropdownMenu>
                <DropdownMenuTrigger
                    render={
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={!canEdit}
                            aria-label="Highlight color"
                            className="relative"
                        >
                            <IconHighlight className="size-4" />
                            <span
                                className="absolute right-1 bottom-1 h-1 w-4 rounded-full border border-background"
                                style={{
                                    backgroundColor: highlightColor,
                                }}
                            />
                        </Button>
                    }
                ></DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="z-40 w-44">
                    {HIGHLIGHT_COLORS.map((option) => (
                        <DropdownMenuCheckboxItem
                            key={option.value}
                            checked={
                                selectedRunStyle?.highlight === option.value
                            }
                            onCheckedChange={() =>
                                editor.setHighlight(option.value)
                            }
                        >
                            <span
                                className="size-3 rounded-full border"
                                style={{
                                    backgroundColor: option.color,
                                }}
                            />
                            {option.label}
                        </DropdownMenuCheckboxItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem
                        checked={!selectedRunStyle?.highlight}
                        onCheckedChange={() => editor.setHighlight(undefined)}
                    >
                        No highlight
                    </DropdownMenuCheckboxItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <ToolbarIconButton
                label="Link"
                disabled={!canEdit}
                onMouseDown={preserveTextSelection}
                onPointerDown={preserveTextSelection}
                onClick={onOpenLinkEditor}
            >
                <IconLink className="size-4" />
            </ToolbarIconButton>
        </div>
    );
}

interface DocxParagraphStylePickerProps {
    selectedParagraphStyleValue: string;
    setParagraphStylePreviewId: React.Dispatch<
        React.SetStateAction<string | null>
    >;
    setParagraphStyle: (styleId?: string) => void;
    canEdit: boolean;
    paragraphStyleOptions: ParagraphStyleDefinition[];
    paragraphStylePreviewId: string | null;
    documentTheme: DocxDocumentTheme;
}
function DocxParagraphStylePicker({
    selectedParagraphStyleValue,
    setParagraphStylePreviewId,
    setParagraphStyle,
    canEdit,
    paragraphStyleOptions,
    paragraphStylePreviewId,
    documentTheme,
}: DocxParagraphStylePickerProps) {
    return (
        <Select
            value={selectedParagraphStyleValue}
            onOpenChange={() => setParagraphStylePreviewId(null)}
            onValueChange={(value) => {
                if (value) {
                    setParagraphStyle(value);
                }
            }}
            disabled={!canEdit}
            modal={false}
        >
            <SelectTrigger
                size="sm"
                className="w-34 min-w-34"
                aria-label="Paragraph style"
            >
                <SelectValue placeholder="Style" />
            </SelectTrigger>
            <SelectContent
                align="start"
                alignItemWithTrigger={false}
                className="z-40 min-w-52.5"
            >
                {paragraphStyleOptions.map((option) => (
                    <PreviewCard
                        key={option.id}
                        open={paragraphStylePreviewId === option.id}
                        onOpenChange={(open) => {
                            setParagraphStylePreviewId((current) =>
                                open
                                    ? option.id
                                    : current === option.id
                                      ? null
                                      : current,
                            );
                        }}
                        openDelay={0}
                        closeDelay={120}
                    >
                        <SelectItem
                            value={option.id}
                            label={option.name}
                            className="relative min-w-47.5"
                            onFocus={() =>
                                setParagraphStylePreviewId(option.id)
                            }
                            onPointerEnter={() =>
                                setParagraphStylePreviewId(option.id)
                            }
                        >
                            <PreviewCardTrigger
                                render={
                                    <span className="block w-full truncate">
                                        {option.name}
                                    </span>
                                }
                            ></PreviewCardTrigger>
                        </SelectItem>
                        <PreviewCardContent
                            side="right"
                            align="start"
                            sideOffset={10}
                            alignOffset={-4}
                            data-slot="paragraph-style-preview-card"
                            className="origin-(--transform-origin) rounded-lg border bg-popover text-popover-foreground shadow-lg/5 transition-opacity duration-100 outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:opacity-0 data-starting-style:opacity-0 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]"
                        >
                            <ParagraphStylePreviewCard
                                documentTheme={documentTheme}
                                option={option}
                            />
                        </PreviewCardContent>
                    </PreviewCard>
                ))}
            </SelectContent>
        </Select>
    );
}

interface DocxDocumentCommandsProps {
    controlsDisabled: boolean;
    onToggleSidebar: () => void;
    pageCount: number;
    activePage: number;
    showNightRenderToggle: boolean;
    documentTheme: DocxDocumentTheme;
    setDocumentTheme: (theme: DocxDocumentTheme) => void;
    onIsDarkChange: (checked: boolean) => void;
    showTrackedChanges: boolean;
    setShowTrackedChanges: (showTrackedChanges: boolean) => void;
    showComments: boolean;
    setShowComments: (showComments: boolean) => void;
    isReadOnly: boolean;
    onIsReadOnlyChange: (checked: boolean) => void;
    editor: DocxEditorController;
    onUploadClick: () => void;
}
function DocxDocumentCommands({
    controlsDisabled,
    onToggleSidebar,
    pageCount,
    activePage,
    showNightRenderToggle,
    documentTheme,
    setDocumentTheme,
    onIsDarkChange,
    showTrackedChanges,
    setShowTrackedChanges,
    showComments,
    setShowComments,
    isReadOnly,
    onIsReadOnlyChange,
    editor,
    onUploadClick,
}: DocxDocumentCommandsProps) {
    return (
        <div className="flex min-h-11 items-center gap-2 overflow-x-auto overflow-y-hidden border-b px-3">
            <ToolbarIconButton
                label="Toggle pages"
                disabled={controlsDisabled}
                onClick={onToggleSidebar}
            >
                <IconLayoutSidebar className="size-4" />
            </ToolbarIconButton>
            <div className="min-w-28 text-sm whitespace-nowrap text-primary">
                Page {pageCount ? activePage : 1} of {pageCount || "-"}
            </div>
            <div className="min-w-0 flex-1" />
            {showNightRenderToggle ? (
                <>
                    <ToolbarIconButton
                        label={
                            documentTheme === "dark"
                                ? "Use light document"
                                : "Use dark document"
                        }
                        disabled={controlsDisabled}
                        onClick={() => {
                            const nextIsDark = documentTheme !== "dark";
                            setDocumentTheme(nextIsDark ? "dark" : "light");
                            onIsDarkChange(nextIsDark);
                        }}
                    >
                        {documentTheme === "dark" ? (
                            <Sun03Glyph className="size-4" />
                        ) : (
                            <Moon02Glyph className="size-4" />
                        )}
                    </ToolbarIconButton>
                    <Separator
                        orientation="vertical"
                        className="mx-1 h-4 self-center"
                    />
                </>
            ) : null}
            <ToolbarIconButton
                label="Show tracked changes"
                active={showTrackedChanges}
                disabled={controlsDisabled}
                onClick={() => setShowTrackedChanges(!showTrackedChanges)}
            >
                <IconFileDiff className="size-4" />
            </ToolbarIconButton>
            <ToolbarIconButton
                label="Show comments"
                active={showComments}
                disabled={controlsDisabled}
                onClick={() => setShowComments(!showComments)}
            >
                <IconMessage className="size-4" />
            </ToolbarIconButton>
            <ToolbarIconButton
                label={
                    isReadOnly ? "Switch to edit mode" : "Switch to read-only"
                }
                active={isReadOnly}
                disabled={controlsDisabled}
                onClick={() => onIsReadOnlyChange(!isReadOnly)}
            >
                <IconPencilOff className="size-4" />
            </ToolbarIconButton>
            <Separator
                orientation="vertical"
                className="mx-1 h-4 self-center"
            />
            <ToolbarIconButton
                label="Import DOCX"
                disabled={editor.isImporting}
                onClick={onUploadClick}
            >
                {editor.isImporting ? (
                    <InlineSpinner className="size-4" />
                ) : (
                    <IconUpload className="size-4" />
                )}
            </ToolbarIconButton>
            <ToolbarIconButton
                label="Download DOCX"
                disabled={controlsDisabled || editor.isImporting}
                onClick={editor.exportDocx}
            >
                <IconDownload className="size-4" />
            </ToolbarIconButton>
        </div>
    );
}

interface useDocxEditorViewportNavigationProps {
    viewportRef: React.RefObject<HTMLDivElement | null>;
    pageCount: number;
    setActivePage: React.Dispatch<React.SetStateAction<number>>;
    pageLayout: import("@extend-ai/react-docx").DocxPageLayoutInfo;
    zoomScale: number;
}
function useDocxEditorViewportNavigation({
    viewportRef,
    pageCount,
    setActivePage,
    pageLayout,
    zoomScale,
}: useDocxEditorViewportNavigationProps) {
    const updateActivePageFromViewport = React.useCallback(() => {
        const viewport = viewportRef.current;
        if (!viewport || !pageCount) return;
        const viewportRect = viewport.getBoundingClientRect();
        const viewportCenter = viewportRect.top + viewportRect.height / 2;
        let closestPage = 1;
        let closestDistance = Number.POSITIVE_INFINITY;
        viewport
            .querySelectorAll<HTMLElement>(
                '[data-docx-page-wrapper="true"][data-index]',
            )
            .forEach((page) => {
                const pageIndex = Number(page.dataset.index);
                if (!Number.isFinite(pageIndex)) return;
                const pageRect = page.getBoundingClientRect();
                const pageCenter = pageRect.top + pageRect.height / 2;
                const distance = Math.abs(pageCenter - viewportCenter);
                if (distance < closestDistance) {
                    closestDistance = distance;
                    closestPage = pageIndex + 1;
                }
            });
        setActivePage((currentPage) =>
            currentPage === closestPage ? currentPage : closestPage,
        );
    }, [pageCount, viewportRef, setActivePage]);
    React.useEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport || !pageCount) return;
        let frameId = 0;
        const handleScroll = () => {
            window.cancelAnimationFrame(frameId);
            frameId = window.requestAnimationFrame(
                updateActivePageFromViewport,
            );
        };
        frameId = window.requestAnimationFrame(updateActivePageFromViewport);
        viewport.addEventListener("scroll", handleScroll, { passive: true });

        return () => {
            window.cancelAnimationFrame(frameId);
            viewport.removeEventListener("scroll", handleScroll);
        };
    }, [pageCount, updateActivePageFromViewport, viewportRef]);
    const scrollToPage = React.useCallback(
        (pageNumber: number) => {
            const viewport = viewportRef.current;
            const targetPageIndex = pageNumber - 1;
            const page = viewport?.querySelector<HTMLElement>(
                `[data-docx-page-wrapper="true"][data-index="${targetPageIndex}"]`,
            );
            setActivePage(pageNumber);
            if (!viewport) return;
            if (!page) {
                const pageStridePx =
                    (pageLayout.pageHeightPx +
                        pageLayout.viewportDefaults.pageGapPx) *
                    (zoomScale / 100);
                viewport.scrollTo({
                    top: Math.max(0, targetPageIndex * pageStridePx - 24),
                    behavior: "auto",
                });

                return;
            }
            viewport.scrollTo({
                top:
                    page.getBoundingClientRect().top -
                    viewport.getBoundingClientRect().top +
                    viewport.scrollTop -
                    24,
                behavior: "auto",
            });
        },
        [
            pageLayout.pageHeightPx,
            pageLayout.viewportDefaults.pageGapPx,
            zoomScale,
            viewportRef,
            setActivePage,
        ],
    );

    return { scrollToPage };
}

interface DocxAlignmentCommandsProps {
    selectedParagraph:
        | import("@extend-ai/react-docx").ParagraphNode
        | undefined;
    canEdit: boolean;
    preserveTextSelection: (
        event: React.MouseEvent<HTMLElement> | React.PointerEvent<HTMLElement>,
    ) => void;
    editor: DocxEditorController;
}
function DocxAlignmentCommands({
    selectedParagraph,
    canEdit,
    preserveTextSelection,
    editor,
}: DocxAlignmentCommandsProps) {
    return (
        <div className="flex shrink-0 items-center gap-1">
            <ToolbarIconButton
                label="Align left"
                active={
                    selectedParagraph?.style?.align === "left" ||
                    !selectedParagraph?.style?.align
                }
                disabled={!canEdit}
                onMouseDown={preserveTextSelection}
                onPointerDown={preserveTextSelection}
                onClick={() => editor.setAlignment("left")}
            >
                <IconAlignLeft className="size-4" />
            </ToolbarIconButton>
            <ToolbarIconButton
                label="Align center"
                active={selectedParagraph?.style?.align === "center"}
                disabled={!canEdit}
                onMouseDown={preserveTextSelection}
                onPointerDown={preserveTextSelection}
                onClick={() => editor.setAlignment("center")}
            >
                <IconAlignCenter className="size-4" />
            </ToolbarIconButton>
            <ToolbarIconButton
                label="Align right"
                active={selectedParagraph?.style?.align === "right"}
                disabled={!canEdit}
                onMouseDown={preserveTextSelection}
                onPointerDown={preserveTextSelection}
                onClick={() => editor.setAlignment("right")}
            >
                <IconAlignRight className="size-4" />
            </ToolbarIconButton>
            <ToolbarIconButton
                label="Justify"
                active={selectedParagraph?.style?.align === "justify"}
                disabled={!canEdit}
                onMouseDown={preserveTextSelection}
                onPointerDown={preserveTextSelection}
                onClick={() => editor.setAlignment("justify")}
            >
                <IconAlignJustified className="size-4" />
            </ToolbarIconButton>
        </div>
    );
}

interface DocxFontStyleCommandsProps {
    canEdit: boolean;
    fontToggleValues: DocxFontToggleValue[];
    preserveTextSelection: (
        event: React.MouseEvent<HTMLElement> | React.PointerEvent<HTMLElement>,
    ) => void;
    applyFontToggleValues: (nextValues: DocxFontToggleValue[]) => void;
}
function DocxFontStyleCommands({
    canEdit,
    fontToggleValues,
    preserveTextSelection,
    applyFontToggleValues,
}: DocxFontStyleCommandsProps) {
    return (
        <ToggleGroup
            className="shrink-0"
            disabled={!canEdit}
            multiple
            value={fontToggleValues}
            onMouseDown={preserveTextSelection}
            onPointerDown={preserveTextSelection}
            onValueChange={(value) =>
                applyFontToggleValues(value as DocxFontToggleValue[])
            }
            spacing={1}
        >
            <ToolbarTooltip label="Bold">
                <ToggleGroupItem aria-label="Bold" size="sm" value="bold">
                    <IconBold className="size-4" />
                </ToggleGroupItem>
            </ToolbarTooltip>
            <ToolbarTooltip label="Italic">
                <ToggleGroupItem aria-label="Italic" size="sm" value="italic">
                    <IconItalic className="size-4" />
                </ToggleGroupItem>
            </ToolbarTooltip>
            <ToolbarTooltip label="Underline">
                <ToggleGroupItem
                    aria-label="Underline"
                    size="sm"
                    value="underline"
                >
                    <IconUnderline className="size-4" />
                </ToggleGroupItem>
            </ToolbarTooltip>
            <ToolbarTooltip label="Strikethrough">
                <ToggleGroupItem
                    aria-label="Strikethrough"
                    size="sm"
                    value="strike"
                >
                    <IconStrikethrough className="size-4" />
                </ToggleGroupItem>
            </ToolbarTooltip>
            <ToolbarTooltip label="Superscript">
                <ToggleGroupItem
                    aria-label="Superscript"
                    size="sm"
                    value="superscript"
                >
                    <IconSuperscript className="size-4" />
                </ToggleGroupItem>
            </ToolbarTooltip>
            <ToolbarTooltip label="Subscript">
                <ToggleGroupItem
                    aria-label="Subscript"
                    size="sm"
                    value="subscript"
                >
                    <IconSubscript className="size-4" />
                </ToggleGroupItem>
            </ToolbarTooltip>
        </ToggleGroup>
    );
}

interface DocxLineSpacingPickerProps {
    selectedLineSpacingValue: string;
    setLineSpacing: (lineMultiple: number) => void;
    canEdit: boolean;
}
function DocxLineSpacingPicker({
    selectedLineSpacingValue,
    setLineSpacing,
    canEdit,
}: DocxLineSpacingPickerProps) {
    return (
        <Select
            value={selectedLineSpacingValue}
            onValueChange={(value) => {
                const nextSpacing = Number(value);
                if (Number.isFinite(nextSpacing)) {
                    setLineSpacing(nextSpacing);
                }
            }}
            disabled={!canEdit}
            modal={false}
        >
            <SelectTrigger
                size="sm"
                className="w-23.5 min-w-23.5"
                aria-label="Line spacing"
            >
                <SelectValue placeholder="Spacing" />
            </SelectTrigger>
            <SelectContent
                align="start"
                alignItemWithTrigger={false}
                className="z-40"
            >
                {LINE_SPACING_OPTIONS.map((spacing) => (
                    <SelectItem key={spacing} value={String(spacing)}>
                        {spacing}x
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

interface DocxFontSizePickerProps {
    selectedRunStyle: import("@extend-ai/react-docx").TextStyle | undefined;
    editor: DocxEditorController;
    canEdit: boolean;
}
function DocxFontSizePicker({
    selectedRunStyle,
    editor,
    canEdit,
}: DocxFontSizePickerProps) {
    return (
        <Select
            value={String(Math.round(selectedRunStyle?.fontSizePt ?? 12))}
            onValueChange={(value) => {
                const nextSize = Number(value);
                if (Number.isFinite(nextSize)) {
                    editor.setFontSize(nextSize);
                }
            }}
            disabled={!canEdit}
            modal={false}
        >
            <SelectTrigger
                size="sm"
                className="w-21.5 min-w-21.5"
                aria-label="Font size"
            >
                <SelectValue placeholder="Size" />
            </SelectTrigger>
            <SelectContent
                align="start"
                alignItemWithTrigger={false}
                className="z-40"
            >
                {FONT_SIZE_OPTIONS.map((size) => (
                    <SelectItem key={size} value={String(size)}>
                        {size} pt
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

interface DocxFontFamilyPickerProps {
    selectedRunStyle: import("@extend-ai/react-docx").TextStyle | undefined;
    editor: DocxEditorController;
    canEdit: boolean;
}
function DocxFontFamilyPicker({
    selectedRunStyle,
    editor,
    canEdit,
}: DocxFontFamilyPickerProps) {
    return (
        <Select
            value={selectedRunStyle?.fontFamily ?? "Calibri"}
            onValueChange={(value) => {
                if (value) {
                    editor.setFontFamily(value);
                }
            }}
            disabled={!canEdit}
            modal={false}
        >
            <SelectTrigger
                size="sm"
                className="w-39 min-w-39"
                aria-label="Font family"
            >
                <SelectValue placeholder="Font" />
            </SelectTrigger>
            <SelectContent
                align="start"
                alignItemWithTrigger={false}
                className="z-40"
            >
                {FONT_FAMILIES.map((fontFamily) => (
                    <SelectItem key={fontFamily} value={fontFamily}>
                        <span style={{ fontFamily }}>{fontFamily}</span>
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

interface useDocxEditorDocumentImportProps {
    uploadedDocxFile: UploadedDocxFile | null;
    url: string | undefined;
    displayFileName: string;
    setIsLoadingDocument: React.Dispatch<React.SetStateAction<boolean>>;
    setLoadError: React.Dispatch<React.SetStateAction<string | undefined>>;
    importDocxFile: (file: File) => Promise<void>;
    setActivePage: React.Dispatch<React.SetStateAction<number>>;
    viewportRef: React.RefObject<HTMLDivElement | null>;
}
function useDocxEditorDocumentImport({
    uploadedDocxFile,
    url,
    displayFileName,
    setIsLoadingDocument,
    setLoadError,
    importDocxFile,
    setActivePage,
    viewportRef,
}: useDocxEditorDocumentImportProps) {
    const remoteDocument = useDocumentFile(
        uploadedDocxFile ? undefined : url,
        displayFileName,
        DOCX_MIME_TYPE,
    );
    const sourceFile = uploadedDocxFile?.file ?? remoteDocument.file;
    const importQueueRef = React.useRef<Promise<void> | null>(null);
    React.useEffect(() => {
        let isCurrent = true;
        if (!sourceFile) {
            setIsLoadingDocument(remoteDocument.isLoading);
            setLoadError(remoteDocument.error?.message);

            return;
        }
        async function importCurrentDocument() {
            if (!isCurrent || !sourceFile) return;
            setIsLoadingDocument(true);
            setLoadError(undefined);
            try {
                await importDocxFile(sourceFile);
                if (isCurrent) {
                    setActivePage(1);
                    viewportRef.current?.scrollTo({ top: 0, left: 0 });
                }
            } catch (error) {
                if (isCurrent)
                    setLoadError(
                        error instanceof Error
                            ? error.message
                            : "Unknown DOCX load error",
                    );
            } finally {
                if (isCurrent) setIsLoadingDocument(false);
            }
        }
        importQueueRef.current = (
            importQueueRef.current ?? Promise.resolve()
        ).then(importCurrentDocument, importCurrentDocument);

        return () => {
            isCurrent = false;
        };
    }, [
        sourceFile,
        remoteDocument.isLoading,
        remoteDocument.error,
        setIsLoadingDocument,
        setLoadError,
        viewportRef,
        importDocxFile,
        setActivePage,
    ]);

    return {};
}

interface useDocxFontCommandsProps {
    selectedRunStyle: import("@extend-ai/react-docx").TextStyle | undefined;
    editor: DocxEditorController;
}
function useDocxFontCommands({
    selectedRunStyle,
    editor,
}: useDocxFontCommandsProps) {
    const fontToggleValues = React.useMemo<DocxFontToggleValue[]>(() => {
        const values: DocxFontToggleValue[] = [];
        if (selectedRunStyle?.bold) values.push("bold");
        if (selectedRunStyle?.italic) values.push("italic");
        if (selectedRunStyle?.underline) values.push("underline");
        if (selectedRunStyle?.strike) values.push("strike");
        if (selectedRunStyle?.verticalAlign === "superscript") {
            values.push("superscript");
        }
        if (selectedRunStyle?.verticalAlign === "subscript") {
            values.push("subscript");
        }

        return values;
    }, [selectedRunStyle]);
    const preserveTextSelection = React.useCallback(
        (
            event:
                | React.MouseEvent<HTMLElement>
                | React.PointerEvent<HTMLElement>,
        ) => event.preventDefault(),
        [],
    );
    const applyFontToggleValues = React.useCallback(
        (nextValues: DocxFontToggleValue[]) => {
            const changedValue =
                nextValues.find((value) => !fontToggleValues.includes(value)) ??
                fontToggleValues.find((value) => !nextValues.includes(value));
            if (changedValue === "bold") {
                editor.toggleBold();
            } else if (changedValue === "italic") {
                editor.toggleItalic();
            } else if (changedValue === "underline") {
                editor.toggleUnderline();
            } else if (changedValue === "strike") {
                editor.toggleStrike();
            } else if (changedValue === "superscript") {
                editor.toggleSuperscript();
            } else if (changedValue === "subscript") {
                editor.toggleSubscript();
            }
        },
        [editor, fontToggleValues],
    );

    return { fontToggleValues, preserveTextSelection, applyFontToggleValues };
}

interface DocxEditablePagesProps {
    editor: DocxEditorController;
    zoomScale: number;
    isReadOnly: boolean;
    renderTrackedChangeCard: ({
        change,
        formattedDate,
        kindLabel,
        snippet,
        style,
    }: import("@extend-ai/react-docx").DocxTrackedChangeCardRenderProps) => React.JSX.Element;
    renderCommentCard: ({
        comment,
        formattedDate,
        snippet,
        style,
    }: import("@extend-ai/react-docx").DocxCommentCardRenderProps) => React.JSX.Element;
    loadingState: React.JSX.Element;
    viewerBackgroundColor: "color-mix(in oklab, var(--muted) 40%, transparent)";
    pageVirtualization: {
        enabled: boolean;
        overscan: number;
        scrollElement: HTMLDivElement | null;
        zoomScale: number;
    };
    handlePageCountChange: (nextPageCount: number) => void;
}
function DocxEditablePages({
    editor,
    zoomScale,
    isReadOnly,
    renderTrackedChangeCard,
    renderCommentCard,
    loadingState,
    viewerBackgroundColor,
    pageVirtualization,
    handlePageCountChange,
}: DocxEditablePagesProps) {
    return (
        <div className="mx-auto flex min-h-full justify-center">
            <div
                className={cn(
                    "origin-top",
                    editor.documentTheme === "dark" &&
                        "docx-night-reader-shell",
                )}
                style={{ zoom: zoomScale / 100 }}
            >
                <DocxEditorViewer
                    editor={editor}
                    mode={isReadOnly ? "read-only" : "edit"}
                    showTrackedChanges={editor.showTrackedChanges}
                    renderTrackedChangeCard={renderTrackedChangeCard}
                    showComments={editor.showComments}
                    renderCommentCard={renderCommentCard}
                    loadingState={loadingState}
                    pageBackgroundColor={
                        editor.documentTheme === "dark" ? "#0a0a0a" : undefined
                    }
                    pageGapBackgroundColor={viewerBackgroundColor}
                    pageVirtualization={pageVirtualization}
                    deferInitialPaginationPaint={false}
                    onPageCountChange={handlePageCountChange}
                />
            </div>
        </div>
    );
}

interface DocxLinkEditorProps {
    linkDraft: string;
    setLinkDraft: React.Dispatch<React.SetStateAction<string>>;
    applyLink: () => void;
    setLinkEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
    editor: DocxEditorController;
}
function DocxLinkEditor({
    linkDraft,
    setLinkDraft,
    applyLink,
    setLinkEditorOpen,
    editor,
}: DocxLinkEditorProps) {
    return (
        <div className="absolute top-3 left-1/2 z-50 flex w-[min(420px,calc(100%-2rem))] -translate-x-1/2 items-center gap-2 rounded-lg border bg-background p-2 shadow-lg">
            <Input
                value={linkDraft}
                onChange={(event) => setLinkDraft(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Enter") {
                        event.preventDefault();
                        applyLink();
                    }
                    if (event.key === "Escape") {
                        setLinkEditorOpen(false);
                    }
                }}
                placeholder="https://example.com"
                aria-label="Link URL"
            />
            <Button type="button" size="sm" onClick={applyLink}>
                Apply
            </Button>
            <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                    editor.setLink(undefined);
                    setLinkEditorOpen(false);
                }}
            >
                Clear
            </Button>
        </div>
    );
}

interface resolveDocxToolbarColumnsProps {
    editor: DocxEditorController;
    pageLayout: import("@extend-ai/react-docx").DocxPageLayoutInfo;
}
function resolveDocxToolbarColumns({
    editor,
    pageLayout,
}: resolveDocxToolbarColumnsProps) {
    const activeNodeIndex =
        editor.selection.kind === "paragraph"
            ? editor.selection.nodeIndex
            : editor.selection.tableIndex;
    const letterheadColumns =
        editor.selection.kind === "paragraph" &&
        paragraphLetterheadFloatSideAtNodeIndex(
            editor.model.nodes,
            editor.selection.nodeIndex,
        )
            ? { count: 2, gapPx: 28 }
            : undefined;
    const sections = editor.model.metadata.sections ?? [];
    const activeSection = sections
        .filter((section) => section.startNodeIndex <= activeNodeIndex)
        .at(-1);
    const activeColumns =
        letterheadColumns ??
        parseToolbarSectionColumns(activeSection?.sectionPropertiesXml) ??
        parseToolbarSectionColumns(
            editor.model.metadata.sectionPropertiesXml,
        ) ??
        pageLayout.columns;

    return { activeColumns };
}

function getDocxEditorPageCount(
    hasDocument: boolean,
    isLoading: boolean,
    error: string | undefined,
    reported: number,
    total: number,
) {
    return hasDocument && !isLoading && !error
        ? Math.max(1, reported || total)
        : 0;
}
