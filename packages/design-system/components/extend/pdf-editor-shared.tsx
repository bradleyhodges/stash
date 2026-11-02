"use client";

import { DocumentScrollArea } from "@repo/design-system/components/extend/document-scroll-area";
import { Button } from "@repo/design-system/components/ui/button";
import { Kbd } from "@repo/design-system/components/ui/kbd";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/ui/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import * as React from "react";

import {
    DEFAULT_SCROLL_AREA_VIEWPORT_SELECTOR,
    PdfEditorScrollAreaResolverContext,
} from "./pdf-editor-context";
import {
    CheckGlyph,
    CloseGlyph,
    type PdfEditorGlyph,
} from "./pdf-editor-glyphs";
import { formatShortcut } from "./pdf-editor-utils";

export type {
    PdfEditorAnnotationMeta,
    PdfEditorToolDefinition,
    PdfEditorToolGroup,
} from "./pdf-editor-catalog";
export {
    getAnnotationColor,
    getAnnotationMeta,
    PDF_EDITOR_ANNOTATION_TOOL_GROUPS,
    PDF_EDITOR_ANNOTATION_TOOLS,
    PDF_EDITOR_DEFAULT_COLOR_PRESETS,
    PDF_EDITOR_DEFAULT_SIGNATURE_FONTS_URL,
    PDF_EDITOR_DEFAULT_STAMP_MANIFEST_URL,
    PDF_EDITOR_FORM_TOOLS,
    PDF_EDITOR_MODE_OPTIONS,
    PDF_EDITOR_SELECTION_COLOR,
    PDF_EDITOR_SIGNATURE_FONTS,
} from "./pdf-editor-catalog";
export type { PdfEditorScrollAreaViewportResolver } from "./pdf-editor-context";
export {
    PdfEditorContextProvider,
    PdfEditorScrollAreaResolverContext,
    resolveDefaultScrollAreaViewport,
    usePdfEditor,
} from "./pdf-editor-context";
export type { PdfEditorGlyph, PdfEditorGlyphProps } from "./pdf-editor-glyphs";
export {
    AlertGlyph,
    AlignBottomGlyph,
    AlignCenterGlyph,
    AlignLeftGlyph,
    AlignMiddleGlyph,
    AlignRightGlyph,
    AlignTopGlyph,
    ArrowDownGlyph,
    ArrowGlyph,
    ArrowsHorizontalGlyph,
    ArrowsVerticalGlyph,
    ArrowUpGlyph,
    BoldGlyph,
    BookOpenGlyph,
    BrushGlyph,
    CalloutGlyph,
    CameraGlyph,
    CheckboxGlyph,
    CheckGlyph,
    ChevronDownGlyph,
    ChevronLeftGlyph,
    ChevronRightGlyph,
    ChevronUpGlyph,
    CircleGlyph,
    ClipboardGlyph,
    CloseGlyph,
    ComboboxGlyph,
    CommentGlyph,
    CommentsGlyph,
    CopyGlyph,
    CursorGlyph,
    DownloadGlyph,
    EditGlyph,
    ExitFullscreenGlyph,
    ExternalLinkGlyph,
    EyeGlyph,
    EyeOffGlyph,
    FileGlyph,
    FilePlusGlyph,
    FileTextGlyph,
    FlagGlyph,
    FullscreenGlyph,
    GridGlyph,
    GroupGlyph,
    HandGlyph,
    HighlighterGlyph,
    ImageGlyph,
    InfoGlyph,
    InsertTextGlyph,
    ItalicGlyph,
    KeyboardGlyph,
    KeyGlyph,
    LayersGlyph,
    LineGlyph,
    LinkGlyph,
    ListboxGlyph,
    ListTreeGlyph,
    LockGlyph,
    MarqueeZoomGlyph,
    MergeGlyph,
    MinusGlyph,
    MoreGlyph,
    MoveGlyph,
    PaletteGlyph,
    PanelLeftGlyph,
    PanelRightGlyph,
    PaperclipGlyph,
    PenGlyph,
    PlusGlyph,
    PolygonGlyph,
    PolylineGlyph,
    PrintGlyph,
    RadioGlyph,
    RedactAreaGlyph,
    RedoGlyph,
    RefreshGlyph,
    ReplaceTextGlyph,
    RotateGlyph,
    SaveGlyph,
    ScissorsGlyph,
    SearchGlyph,
    ShieldGlyph,
    SignatureGlyph,
    SlidersGlyph,
    SparklesGlyph,
    SquareGlyph,
    SquigglyGlyph,
    StampGlyph,
    StickyNoteGlyph,
    StrikethroughGlyph,
    TextFieldGlyph,
    TextFontGlyph,
    TextGlyph,
    TrashGlyph,
    UnderlineGlyph,
    UndoGlyph,
    UngroupGlyph,
    UnlockGlyph,
    UploadGlyph,
    ZoomInGlyph,
    ZoomOutGlyph,
} from "./pdf-editor-glyphs";
export type {
    PdfEditorContextValue,
    PdfEditorDialogRequest,
    PdfEditorFeatureFlags,
    PdfEditorLeftPanel,
    PdfEditorMode,
    PdfEditorNormalizedRect,
    PdfEditorNoticeTone,
    PdfEditorResolvedFeatures,
    PdfEditorRightPanel,
    PdfEditorSelectionAction,
    PdfEditorSelectionPage,
    PdfEditorSelectionPayload,
} from "./pdf-editor-model";
export { PDF_EDITOR_DEFAULT_FEATURES } from "./pdf-editor-model";
export {
    clamp,
    downloadArrayBuffer,
    downloadBlob,
    ensurePdfExtension,
    formatBytes,
    formatDateTime,
    formatRelativeDate,
    formatShortcut,
    getPdfFileName,
    isMacPlatform,
    isTypingTarget,
    noop,
    readFileAsArrayBuffer,
    toArrayBuffer,
    toNormalizedRect,
    uniqueName,
    withFileNameSuffix,
} from "./pdf-editor-utils";

export function PdfEditorTooltip({
    label,
    shortcut,
    children,
}: {
    label: React.ReactNode;
    shortcut?: string;
    children: React.ReactNode;
}) {
    return (
        <Tooltip>
            <TooltipTrigger
                render={<span className="inline-flex">{children}</span>}
            ></TooltipTrigger>
            <TooltipContent side="bottom">
                <span className="inline-flex items-center gap-2">
                    {label}
                    {shortcut ? (
                        <Kbd className="h-4 min-w-4 px-1 text-[10px]">
                            {formatShortcut(shortcut)}
                        </Kbd>
                    ) : null}
                </span>
            </TooltipContent>
        </Tooltip>
    );
}

export function PdfEditorToolButton({
    label,
    shortcut,
    active = false,
    className,
    children,
    size = "icon-sm",
    variant = "ghost",
    ...props
}: Omit<ButtonProps, "variant" | "size" | "children"> & {
    label: string;
    shortcut?: string;
    active?: boolean;
    size?: ButtonProps["size"];
    variant?: ButtonProps["variant"];
    children: React.ReactNode;
}) {
    return (
        <PdfEditorTooltip label={label} shortcut={shortcut}>
            <Button
                type="button"
                variant={variant}
                size={size}
                aria-label={label}
                aria-pressed={active}
                data-active={active ? "" : undefined}
                className={cn(
                    active &&
                        "bg-accent text-accent-foreground ring-1 ring-ring/40 ring-inset",
                    className,
                )}
                {...props}
            >
                {children}
            </Button>
        </PdfEditorTooltip>
    );
}

export function PdfEditorToolbarSeparator({
    className,
}: {
    className?: string;
}) {
    return (
        <div
            aria-hidden="true"
            className={cn(
                "mx-1 h-4 w-px shrink-0 self-center bg-border",
                className,
            )}
        />
    );
}

export function PdfEditorPanelHeader({
    title,
    description,
    actions,
    onClose,
}: {
    title: React.ReactNode;
    description?: React.ReactNode;
    actions?: React.ReactNode;
    onClose?: () => void;
}) {
    return (
        <div className="flex shrink-0 items-start justify-between gap-2 border-b px-3 py-2.5">
            <div className="min-w-0">
                <div className="truncate text-sm font-medium text-foreground">
                    {title}
                </div>
                {description ? (
                    <div className="mt-0.5 text-xs text-muted-foreground">
                        {description}
                    </div>
                ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
                {actions}
                {onClose ? (
                    <PdfEditorToolButton
                        label="Close panel"
                        size="icon-xs"
                        onClick={onClose}
                    >
                        <CloseGlyph className="size-3.5" />
                    </PdfEditorToolButton>
                ) : null}
            </div>
        </div>
    );
}

export function PdfEditorEmptyState({
    glyph: Glyph,
    title,
    description,
    action,
    className,
}: {
    glyph?: PdfEditorGlyph;
    title: React.ReactNode;
    description?: React.ReactNode;
    action?: React.ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                "flex flex-col items-center gap-2 px-4 py-10 text-center",
                className,
            )}
        >
            {Glyph ? (
                <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                    <Glyph className="size-5" />
                </div>
            ) : null}
            <div className="text-sm font-medium text-foreground">{title}</div>
            {description ? (
                <div className="max-w-56 text-xs text-muted-foreground">
                    {description}
                </div>
            ) : null}
            {action ? <div className="mt-2">{action}</div> : null}
        </div>
    );
}

export function PdfEditorSection({
    title,
    actions,
    children,
    className,
}: {
    title?: React.ReactNode;
    actions?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <section className={cn("space-y-2", className)}>
            {title || actions ? (
                <div className="flex items-center justify-between gap-2">
                    {title ? (
                        <div className="text-xs font-medium text-muted-foreground">
                            {title}
                        </div>
                    ) : (
                        <span />
                    )}
                    {actions}
                </div>
            ) : null}
            {children}
        </section>
    );
}

export function PdfEditorFieldLabel({
    children,
    htmlFor,
    className,
}: {
    children: React.ReactNode;
    htmlFor?: string;
    className?: string;
}) {
    return (
        <label
            htmlFor={htmlFor}
            className={cn(
                "block text-xs font-medium text-foreground",
                className,
            )}
        >
            {children}
        </label>
    );
}

export function PdfEditorCheckbox({
    checked,
    disabled,
    label,
    description,
    onCheckedChange,
    className,
}: {
    checked: boolean;
    disabled?: boolean;
    label: React.ReactNode;
    description?: React.ReactNode;
    onCheckedChange: (checked: boolean) => void;
    className?: string;
}) {
    return (
        <button
            type="button"
            role="checkbox"
            aria-checked={checked}
            disabled={disabled}
            onClick={() => onCheckedChange(!checked)}
            className={cn(
                "flex w-full items-start gap-2 rounded-md px-1 py-1 text-left text-sm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                className,
            )}
        >
            <span
                aria-hidden="true"
                className={cn(
                    "mt-0.5 grid size-4 shrink-0 place-items-center rounded border transition-colors",
                    checked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input bg-background",
                )}
            >
                {checked ? <CheckGlyph className="size-3" /> : null}
            </span>
            <span className="min-w-0">
                <span className="block leading-4">{label}</span>
                {description ? (
                    <span className="block text-xs text-muted-foreground">
                        {description}
                    </span>
                ) : null}
            </span>
        </button>
    );
}

export function PdfEditorSwatch({
    color,
    active,
    label,
    onClick,
    size = "md",
}: {
    color: string;
    active?: boolean;
    label?: string;
    onClick?: () => void;
    size?: "sm" | "md";
}) {
    const isTransparent = color === "transparent";
    const accessibleLabel = label ?? (isTransparent ? "No fill" : color);
    const swatch = (
        <button
            type="button"
            aria-label={accessibleLabel}
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                "relative shrink-0 rounded-full border border-black/10 transition-transform outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-white/15",
                size === "sm" ? "size-4" : "size-5",
                active &&
                    "ring-2 ring-ring ring-offset-2 ring-offset-background",
            )}
            style={
                isTransparent
                    ? {
                          backgroundImage:
                              "linear-gradient(45deg, transparent 45%, #ef4444 45%, #ef4444 55%, transparent 55%)",
                          backgroundColor: "#fff",
                      }
                    : { backgroundColor: color }
            }
        />
    );

    return label ? (
        <PdfEditorTooltip label={label}>{swatch}</PdfEditorTooltip>
    ) : (
        swatch
    );
}

function setRefValue<T>(ref: React.Ref<T> | undefined, value: T | null) {
    if (!ref) return;
    if (typeof ref === "function") {
        ref(value);
    } else {
        ref.current = value;
    }
}

export function PdfEditorScrollArea({
    children,
    className,
    orientation = "vertical",
    scrollbarGutter = true,
    viewportClassName,
    viewportProps,
    viewportRef,
}: {
    children: React.ReactNode;
    className?: string;
    orientation?: "vertical" | "horizontal" | "both";
    scrollbarGutter?: boolean;
    viewportClassName?: string;
    viewportProps?: React.HTMLAttributes<HTMLDivElement>;
    viewportRef?: React.Ref<HTMLDivElement>;
}) {
    const resolveViewport = React.useContext(
        PdfEditorScrollAreaResolverContext,
    );
    const containerRef = React.useRef<HTMLDivElement | null>(null);
    const { className: viewportPropsClassName, ...resolvedViewportProps } =
        viewportProps ?? {};
    const setViewportRef = React.useCallback(
        (viewport: HTMLDivElement | null) => {
            setRefValue(viewportRef, viewport);
        },
        [viewportRef],
    );
    React.useLayoutEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const viewport = resolveViewport(container);
        if (!viewport) {
            console.error(
                `PDFEditor could not resolve the scroll viewport. Add ${DEFAULT_SCROLL_AREA_VIEWPORT_SELECTOR} to your ScrollArea viewport or pass resolveScrollAreaViewport.`,
            );

            return;
        }
        setViewportRef(viewport);

        return () => setViewportRef(null);
    }, [resolveViewport, setViewportRef]);

    return (
        <div
            ref={containerRef}
            data-slot="pdf-editor-scroll-area"
            className={cn("size-full min-h-0", className)}
        >
            <DocumentScrollArea
                className="size-full min-h-0"
                orientation={orientation}
                scrollbarGutter={scrollbarGutter}
            >
                <div
                    {...resolvedViewportProps}
                    data-slot="pdf-editor-scroll-content"
                    className={cn(
                        "min-h-full",
                        viewportPropsClassName,
                        viewportClassName,
                    )}
                >
                    {children}
                </div>
            </DocumentScrollArea>
        </div>
    );
}

type ButtonProps = React.ComponentProps<typeof Button>;
